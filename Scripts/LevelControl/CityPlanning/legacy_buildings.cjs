// 使用现有工作台的楼栋识别与轮廓计算，保留未绑定宗地的自由建筑。
'use strict';
const recipe = require('../Web/city_recipe.js');
const items = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const byId = new Map(items.map(c => [c.id, c]));
const buildings = recipe.scan(items).map(b => {
  const members = b.ids.map(id => byId.get(id)).filter(Boolean);
  const {params} = recipe.init(b, members);
  const {id, name, group, ids, source, anchorId, sizeCm, positionCm, yawDegrees} = b;
  return {
    id, name, group, source, anchorId, ids, sizeCm, positionCm, yawDegrees,
    floors: params.floors, priority: params.priority || 'P3', lotId: b.cityLotId || null,
    locked: members.some(c => c.locked), missing: b.missingIds || [],
    restoreIds: members.flatMap(c => (c.citySource || []).map(part => part.id)),
    polygons: recipe.polygons(b).map(p => p.points)
  };
});
process.stdout.write(JSON.stringify(buildings));
