"""Recompute the Quest 3 Plan A decision table offline from the published turn data."""

from collections import Counter
from json import loads
from pathlib import Path
from statistics import median

SOURCE = Path(__file__).resolve().parents[1] / "output/qa/quest3-qwen-plan-a.json"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def tightest_packet(row, first_ms, next_ms):
    """Replay continuous 1x consumption from the first application callback."""
    arrivals = row["packetMs"]
    key = row["id"]
    require(arrivals == sorted(arrivals) and row["firstSignalPacketMs"] in arrivals
            and 0 < arrivals[0] <= arrivals[-1] <= row["totalMs"], f"{key}: invalid arrival times")
    available_ms = 0
    margins = []
    for index, arrival in enumerate(arrivals):
        margins.append(row["firstCallbackMs"] + available_ms - arrival)
        available_ms += first_ms if not index else next_ms
    # Only the last packet may have a short tail.
    require(available_ms - row["durationMs"] in (0, next_ms - first_ms),
            f"{key}: inconsistent audio length")
    return margins.index(min(margins)) + 1, min(margins)


def report(name, rows, expected):
    rtfs, onsets, packets = [], [], []
    uninterrupted = passed = 0
    for row in rows:
        key = row["id"]
        require(row["exitCode"] == 0 and row["awake"] and row["naturalEnd"] and row["drained"],
                f"{key}: incomplete run")
        require(row["durationMs"] > 0 and row["consumed"] == row["durationMs"] * 24,
                f"{key}: sample count disagrees with 24 kHz duration")
        adds = row["appendMs"]
        require(adds and adds == sorted(adds) and len(adds) == len(row["waitMs"])
                and 0 < row["firstSignalPacketMs"] < adds[0] <= adds[-1]
                <= row["closeMs"] <= row["totalMs"], f"{key}: check incremental input")
        require(row["firstSignalPacketMs"] <= row["outputMs"]
                and 0 < row["firstCallbackMs"] <= row["outputMs"], f"{key}: check output clock")
        rtf = row["totalMs"] / row["durationMs"]
        clean = row["emptyEvents"] == row["emptyFrames"] == row["xruns"] == 0
        uninterrupted += clean
        passed += clean and rtf < 1 and row["outputMs"] <= 500
        rtfs.append(rtf)
        packets.append(row["firstSignalPacketMs"])
        onsets.append(row["outputMs"])
    n = len(rows)
    counts = n, sum(t < 1 for t in rtfs), sum(t <= 500 for t in onsets), uninterrupted, passed
    require(counts == expected, f"{name}: counts {counts} differ from published results {expected}")
    print(f"{name:8} RTF {median(rtfs):.3f} | voiced packet {median(packets):.1f} ms | "
          f"output {median(onsets):.1f} ms | continuous {uninterrupted}/{n} | pass {passed}/{n}")


def main():
    data = loads(SOURCE.read_text(encoding="utf-8"))
    groups = data["groups"]
    require(data["sampleRate"] == 24000, "unexpected sample rate")
    cases = Counter(r["case"] for r in groups["A"])
    require(len(cases) == 12 and cases == Counter(r["case"] for r in groups["B"]),
            "A and B need matching cases and repetition counts")
    turns = {r["id"]: r for rows in groups.values() for r in rows}
    require(len(turns) == sum(map(len, groups.values())), "duplicate turn ID")
    # Each tuple counts trials, RTF < 1, estimated onset <= 500 ms, continuous, all three.
    report("control", groups["control"], (2, 0, 2, 0, 0))
    report("A", groups["A"], (14, 14, 14, 14, 14))
    report("B", groups["B"], (14, 12, 14, 10, 10))
    report("B_retry", groups["B_retry"], (2, 2, 2, 2, 2))
    limits = {key: tightest_packet(row, data["firstPacketMsOfAudio"], data["nextPacketMsOfAudio"])
              for key, row in turns.items() if not row["exitCode"]}
    require(all(limits[r["id"]][0] == 2 for r in groups["A"]), "check A limiting packet")
    print("Tightest packet at constant speed | estimated margin | measured queue shortage")
    for key in ("old1", "old2", "z2", "vfy2", "vfy13", "copy10", "copy11", "copy12", "copy13"):
        index, margin = limits[key]
        r = turns[key]
        print(f"{key:8} {index:2}/{len(r['packetMs']):2} | {margin:+7.1f} ms | "
              f"{r['emptyFrames'] / 24:6.1f} ms")


if __name__ == "__main__":
    main()
