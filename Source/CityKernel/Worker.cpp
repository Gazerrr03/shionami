// city-kernel/1 本地工作进程。只读写 UTF-8 JSON 行，不依赖 UE 或任何场景文件。
#include <rapidjson/document.h>
#include <rapidjson/stringbuffer.h>
#include <rapidjson/writer.h>
#include <algorithm>
#include <cmath>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace city {
using rapidjson::Document;
using rapidjson::Value;
using Pool = Document::AllocatorType;
constexpr double ToleranceCm = 0.01;
constexpr double MaxCoord = 1e8;
constexpr unsigned MaxParcels = 4096;

void require(bool condition, const std::string& message) {
    if (!condition) throw std::invalid_argument(message);
}

const Value& field(const Value& obj, const char* name) {
    require(obj.IsObject() && obj.HasMember(name), std::string("缺少字段 ") + name);
    return obj[name];
}

std::string text(const Value& obj, const char* name) {
    const auto& item = field(obj, name);
    require(item.IsString(), std::string("需要字符串 ") + name);
    return {item.GetString(), item.GetStringLength()};
}

Value str(const std::string& s, Pool& pool) {
    return Value(s.data(), static_cast<rapidjson::SizeType>(s.size()), pool);
}

double number(const Value& item, double low, double high, const char* name) {
    require(item.IsNumber() && item.GetDouble() >= low && item.GetDouble() <= high,
            std::string("无效数值或超出范围 ") + name);
    return item.GetDouble();
}

// 设计坐标与 UE 数据之间只做米、厘米和局部原点转换，屏幕 Y 轴反转由视口负责。
Value roundTrip(const Value& request, Pool& pool) {
    const auto& input = field(request, "pointM");
    const auto& base = field(request, "originCm");
    require(input.IsArray() && input.Size() == 3 && base.IsArray() && base.Size() == 3,
            "坐标和原点都需要三个分量");
    Value cm(rapidjson::kArrayType), metres(rapidjson::kArrayType), result(rapidjson::kObjectType);
    for (unsigned i = 0; i < 3; ++i) {
        double origin = number(base[i], -MaxCoord, MaxCoord, "originCm");
        double value = origin + number(input[i], -1e6, 1e6, "pointM") * 100.0;
        require(std::abs(value) <= MaxCoord, "超出局部厘米坐标范围");
        cm.PushBack(value, pool);
        metres.PushBack((value - origin) / 100.0, pool);
    }
    result.AddMember("pointCm", cm, pool).AddMember("pointM", metres, pool);
    return result;
}

// 几何运算使用局部厘米和双精度。矩形的第 0 条边保留来向，允许旋转和反向。
struct Point {
    double x, y;
    Point operator-(Point b) const { return {x-b.x, y-b.y}; }
    double length() const { return std::hypot(x, y); }
    double dot(Point b) const { return x*b.x + y*b.y; }
    Point towards(Point b, double t) const {
        return {x + (b.x-x)*t, y + (b.y-y)*t};
    }
    Value json(Pool& pool) const {
        Value p(rapidjson::kArrayType);
        p.PushBack(x, pool).PushBack(y, pool);
        return p;
    }
};

std::vector<Point> points(const Value& input, unsigned low, unsigned high) {
    require(input.IsArray() && low <= input.Size() && input.Size() <= high, "顶点数量无效");
    std::vector<Point> out;
    for (const auto& p : input.GetArray()) {
        require(p.IsArray() && p.Size() == 2, "每个顶点需要两个坐标");
        out.push_back({number(p[0], -MaxCoord, MaxCoord, "X"),
                       number(p[1], -MaxCoord, MaxCoord, "Y")});
    }
    return out;
}

Value ring(Point p, Point q, Point r, Point s, Pool& pool) {
    Value polygon(rapidjson::kArrayType);
    for (Point corner : {p, q, r, s}) polygon.PushBack(corner.json(pool), pool);
    return polygon;
}

// 里程按折线累计。切点吸附已有顶点时不产生零长段，方向取后一段。
Value split(const Value& request, Pool& pool) {
    auto line = points(field(request, "pointsCm"), 2, 4096);
    std::vector<double> chain{0};
    for (size_t i = 1; i < line.size(); ++i) {
        double length = (line[i]-line[i-1]).length();
        require(length > ToleranceCm, "折线存在重合或过短的线段");
        chain.push_back(chain.back() + length);
    }
    double total = chain.back();
    double at = !request.HasMember("atCm") || request["atCm"].IsNull()
        ? total/2 : number(request["atCm"], 0, total, "atCm");
    require(at > ToleranceCm && total-at > ToleranceCm, "切分里程必须在折线内部");
    size_t i = 1;
    while (i+1 < line.size() && chain[i] < at-ToleranceCm) ++i;
    const bool snap = i+1 < line.size() && std::abs(chain[i]-at) <= ToleranceCm;
    Point cut = line[i];
    if (snap) at = chain[i];
    else cut = line[i-1].towards(line[i], (at-chain[i-1])/(chain[i]-chain[i-1]));
    Value left(rapidjson::kArrayType), right(rapidjson::kArrayType);
    for (size_t j = 0; j < i; ++j) left.PushBack(line[j].json(pool), pool);
    left.PushBack(cut.json(pool), pool);
    right.PushBack(cut.json(pool), pool);
    if (snap) ++i;
    for (size_t j = i; j < line.size(); ++j) right.PushBack(line[j].json(pool), pool);
    Point delta = line[i] - line[i-1];
    double len = delta.length();
    Point direction{delta.x/len, delta.y/len};
    Value result(rapidjson::kObjectType);
    result.AddMember("lengthCm", total, pool).AddMember("atCm", at, pool)
          .AddMember("pointCm", cut.json(pool), pool).AddMember("direction", direction.json(pool), pool)
          .AddMember("leftCm", left, pool).AddMember("rightCm", right, pool);
    return result;
}

// 只支持第一阶段约定的矩形范围，拒绝交叉、退化、斜四边形和锁定区域。
Value solve(const Value& request, Pool& pool) {
    const auto& area = field(request, "area");
    const auto& rules = field(request, "rules");
    const auto through = text(request, "through");
    require(through == "parcel" || through == "building", "无效的生成层级");
    const bool built = through == "building";
    const auto id = text(area, "id");
    require((id == "zone-east" || id == "zone-west")
            && (!area.HasMember("locked") || area["locked"].IsFalse()),
            "目标必须是未锁定的河岸东段或西段");
    auto corners = points(field(area, "polygonCm"), 4, 4);
    Point a = corners[0], b = corners[1], c = corners[2], d = corners[3];
    Point u = b-a, v = d-a;
    double width = u.length(), depth = v.length();
    require(std::min(width, depth) > ToleranceCm && ((c-b)-v).length() <= ToleranceCm
            && std::abs(u.dot(v)) <= ToleranceCm * std::min(width, depth),
            "需要有效矩形，第一条边为临街边");
    auto rule = [&](const char* key, double low=1, double high=1e6) {
        return number(field(rules, key), low, high, key);
    };
    double count = std::floor((width+1e-7)/rule("minFrontageCm"));
    require(count >= 1 && count <= MaxParcels, "面宽不足或分宗数量超过 4096");
    auto n = static_cast<unsigned>(count);
    Value issues(rapidjson::kArrayType), generated(rapidjson::kArrayType);
    double setback = 0, house = 0, floors = 0, height = 0, back = 0, coverage = 0, far = 0;
    if (built) {
        setback = rule("streetSetbackCm", 0);
        house = rule("depthCm");
        floors = rule("floors", 1, 300);
        require(std::floor(floors) == floors, "层数必须是整数");
        require(setback + house <= depth + 1e-7, "退街和建筑进深超过地界");
        height = rule("groundHeightCm") + (floors-1) * rule("upperHeightCm");
        back = std::max(0., depth-setback-house);
        coverage = house/depth;
        far = house*floors/depth;
        // 超限仍返回诊断和完整候选，便于用户调低楼层或进深。
        auto check = [&](const char* code, const char* message, double actual, double limit) {
            if (actual <= limit + 1e-12) return;
            Value issue(rapidjson::kObjectType);
            issue.AddMember("code", str(code, pool), pool).AddMember("message", str(message, pool), pool)
                 .AddMember("areaId", str(id, pool), pool).AddMember("actual", actual, pool)
                 .AddMember("limit", limit, pool);
            issues.PushBack(issue, pool);
        };
        check("COVERAGE_EXCEEDED", "建筑覆盖率超过上限", coverage, rule("maxCoverage", 0, 1));
        check("FAR_EXCEEDED", "容积率超过上限", far, rule("maxFar", 0, 300));
    }
    auto prefix = id.substr(5);
    for (unsigned i = 0; i < n; ++i) {
        auto suffix = std::to_string(i+1);
        double t0 = i/count, t1 = (i+1)/count;
        Point p = a.towards(b, t0), q = a.towards(b, t1);
        Point s = d.towards(c, t0), r = d.towards(c, t1);
        Value row(rapidjson::kObjectType);
        row.AddMember("parcelId", str(prefix+"-p"+suffix, pool), pool)
           .AddMember("parcelCm", ring(p, q, r, s, pool), pool);
        if (built) {
            double first = setback/depth, last = (setback+house)/depth;
            Point frontA = p.towards(s, first), frontB = q.towards(r, first);
            Value door = frontA.towards(frontB, .5).json(pool);
            door.PushBack(0, pool);
            row.AddMember("buildingId", str(prefix+"-b"+suffix, pool), pool)
               .AddMember("footprintCm", ring(frontA, frontB, q.towards(r,last), p.towards(s,last), pool), pool)
               .AddMember("doorCm", door, pool);
        }
        generated.PushBack(row, pool);
    }
    Value metrics(rapidjson::kObjectType), result(rapidjson::kObjectType);
    metrics.AddMember("parcelCount", n, pool).AddMember("buildingCount", built ? n : 0, pool)
           .AddMember("lotAreaM2", width*depth/10000, pool).AddMember("footprintM2", width*house/10000, pool)
           .AddMember("grossFloorAreaM2", width*house*floors/10000, pool).AddMember("far", far, pool)
           .AddMember("coverage", coverage, pool).AddMember("heightCm", height, pool)
           .AddMember("backYardDepthCm", back, pool);
    result.AddMember("metrics", metrics, pool).AddMember("generated", generated, pool)
          .AddMember("issues", issues, pool);
    return result;
}

Value dispatch(const Document& request, Pool& pool) {
    auto op = text(request, "op");
    if (op == "split") return split(request, pool);
    if (op == "roundTrip") return roundTrip(request, pool);
    if (op == "solve") return solve(request, pool);
    require(op == "ping", "未知的几何操作");
    Value result(rapidjson::kObjectType);
    result.AddMember("protocol", "city-kernel/1", pool)
          .AddMember("toleranceCm", ToleranceCm, pool);
    return result;
}

// 单行错误只影响对应任务，下一行可直接继续。stdout 保持纯协议输出。
void respond(const std::string& line) {
    Document input, reply(rapidjson::kObjectType);
    Pool& pool = reply.GetAllocator();
    try {
        require(line.size() <= 1024*1024 && line.find('\0') == std::string::npos, "请求过大或包含空字符");
        input.Parse<rapidjson::kParseFullPrecisionFlag | rapidjson::kParseValidateEncodingFlag |
                    rapidjson::kParseIterativeFlag>(line.c_str());
        require(!input.HasParseError() && input.IsObject(), "JSON 行无效");
        auto id = text(input, "taskId");
        require(!id.empty() && id.size() <= 128, "任务号无效");
        reply.AddMember("taskId", str(id, pool), pool);
        Value data = dispatch(input, pool);
        reply.AddMember("ok", true, pool).AddMember("result", data, pool);
    } catch (const std::exception& e) {
        reply.AddMember("ok", false, pool).AddMember("error", str(e.what(), pool), pool);
    }
    rapidjson::StringBuffer output;
    rapidjson::Writer<rapidjson::StringBuffer> writer(output);
    reply.Accept(writer);
    std::cout << output.GetString() << '\n' << std::flush;
}
} // namespace city

int main() {
    std::ios::sync_with_stdio(false);
    std::string line;
    while (std::getline(std::cin, line)) city::respond(line);
}
