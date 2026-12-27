// GPU choice belongs to the browser running the game. A USB reverse tunnel
// from Quest Browser does not give it the graphics resources of the host.
export function townQuality(query, headset) {
  const choice = query.get('quality')
  if (!headset && choice === 'pc') return { name:'pc', scale:1, foveation:0, original:true }
  if (choice === 'fast') return { name:'fast', scale:.82, foveation:.35 }
  return { name:'balanced', scale:headset ? .93 : 1, foveation:headset ? .26 : 0 }
}

// Paired thresholds share the same trunk pivot. Never drop all representations
// for a distance band, or draw the card on top of its own mesh.
export function vegetation(name) {
  const [near, middle, far, woods, grove, garden] = name === 'pc'
    ? [19,60,166,64,112,94]
    : name === 'fast' ? [5.5,16,46,22,34,49] : [8,27,64,29,48,60]
  return {
    trees:[0,near], medium:[near,middle], treeFar:[middle,far], outline:[far,far], canopy:[far],
    woods:[0,woods], thicket:[woods,grove], grove:[grove],
    garden:[0,garden,near,middle,Math.min(far,garden*.82)],
  }
}
