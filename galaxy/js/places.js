// The Solar System, famous places in the galaxy, and the guided tour.
(function (root) {
  // a: AU, period: days, radius and mass: Earths, temp: average kelvin, spin: hours.
  const SOLAR = [
    { name: 'Mercury', a: 0.387, e: 0.206, tilt: 7, period: 87.97, radius: 0.383, mass: 0.055, temp: 440, spin: 1408,
      text: 'The smallest planet and the fastest. Daytime reaches 430 °C, yet nights fall to -180 °C because there is almost no air to hold the heat.',
      look: { type: 0, a: '#5d5650', b: '#a99f95', c: '#d8cfc4', craters: 1 } },
    { name: 'Venus', a: 0.723, e: 0.007, tilt: 3.4, period: 224.7, radius: 0.949, mass: 0.815, temp: 737, spin: -5832,
      text: 'The hottest planet. Thick clouds of sulphuric acid trap heat, and the ground is hot enough to melt lead.',
      look: { type: 3, a: '#c89a56', b: '#ecd39b', c: '#fff0cb', bands: 5, turb: 1.6, air: '#ffe2a6' } },
    { name: 'Earth', a: 1, e: 0.017, tilt: 0, period: 365.25, radius: 1, mass: 1, temp: 288, spin: 23.9,
      text: 'Home. The only place in the universe where we know life exists.',
      look: { type: 4, a: '#123a7a', b: '#3f7a3f', c: '#ffffff', air: '#6fb2ff' }, moons: [['Moon', 0.273, '#b9b5ae']] },
    { name: 'Mars', a: 1.524, e: 0.093, tilt: 1.8, period: 687, radius: 0.532, mass: 0.107, temp: 210, spin: 24.6,
      text: 'A cold desert with the tallest volcano in the Solar System, Olympus Mons, about two and a half times as high as Everest.',
      look: { type: 0, a: '#6b2f1c', b: '#c0623a', c: '#e9a777', caps: 0.93, air: '#ffb08a' } },
    { name: 'Jupiter', a: 5.203, e: 0.048, tilt: 1.3, period: 4333, radius: 11.21, mass: 317.8, temp: 165, spin: 9.9,
      text: 'The giant. All the other planets would fit inside it together. Its Great Red Spot is a storm wider than Earth.',
      look: { type: 3, a: '#8a5a3c', b: '#d8b48c', c: '#f4e6d0', bands: 15, turb: 0.7, spot: 1, air: '#e8c9a0' },
      moons: [['Io', 0.286, '#e8d36a'], ['Europa', 0.245, '#d9d2c4'], ['Ganymede', 0.413, '#a89a8a'], ['Callisto', 0.378, '#7c7168']] },
    { name: 'Saturn', a: 9.537, e: 0.054, tilt: 2.5, period: 10759, radius: 9.45, mass: 95.2, temp: 134, spin: 10.7,
      text: 'Its rings are countless pieces of ice and rock. They stretch about 280,000 km from edge to edge, but are mostly only about ten metres thick.',
      look: { type: 3, a: '#b08d5c', b: '#e2c793', c: '#f7e8c4', bands: 11, turb: 0.3, air: '#f1d9a8' }, rings: 'saturn',
      moons: [['Titan', 0.404, '#e0a64e']] },
    { name: 'Uranus', a: 19.19, e: 0.047, tilt: 0.8, period: 30687, radius: 4.01, mass: 14.5, temp: 76, spin: -17.2,
      text: 'It rolls around the Sun on its side, so each pole gets 42 years of daylight and then 42 years of night.',
      look: { type: 3, a: '#7fc4cf', b: '#a9e0e6', c: '#d3f4f5', bands: 4, turb: 0.15, air: '#b5f0f5' }, rings: 'uranus' },
    { name: 'Neptune', a: 30.07, e: 0.009, tilt: 1.8, period: 60190, radius: 3.88, mass: 17.1, temp: 72, spin: 16.1,
      text: 'The windiest planet: gusts pass 2,000 km/h. It takes 165 years to go once around the Sun.',
      look: { type: 3, a: '#1f3f9e', b: '#3f72d8', c: '#a8cbff', bands: 6, turb: 0.8, air: '#6f9dff' } },
    { name: 'Pluto', a: 39.48, e: 0.249, tilt: 17.2, period: 90560, radius: 0.186, mass: 0.0022, temp: 44, spin: -153,
      text: 'A dwarf planet with mountains of water ice and a bright heart-shaped plain of frozen nitrogen.',
      look: { type: 0, a: '#6d4c3a', b: '#c9ab8c', c: '#f3e7d8', air: '#8fb4ff' } },
  ];

  // l, b: galactic longitude and latitude. dist and size in parsecs, wide in light years.
  const PLACES = [
    { name: 'Sagittarius A*', kind: 'Supermassive black hole', l: 359.944, b: -0.046, dist: 8178, size: 1, shape: 'hole', far: true,
      text: 'The heart of the Milky Way: a black hole as heavy as 4 million Suns. Everything in the galaxy turns around this point. The glowing disc is drawn far larger than life.' },
    { name: 'Orion Nebula', kind: 'Star nursery', l: 209.01, b: -19.38, dist: 412, size: 7.4, wide: 24, shape: 'cloud', colors: ['#ff6a8a', '#7aa8ff', '#c78bff'],
      text: 'The nearest big star factory. You can see it without a telescope as the fuzzy patch in Orion\'s sword.' },
    { name: 'Pleiades', kind: 'Star cluster', l: 166.57, b: -23.52, dist: 136, size: 4, wide: 26, shape: 'cluster', colors: ['#a9c8ff', '#dce8ff'],
      text: 'The Seven Sisters, known in India as Krittika. A family of more than 1,000 stars, only about 100 million years old.' },
    { name: 'Eagle Nebula', kind: 'Star nursery', l: 16.95, b: 0.79, dist: 1740, size: 21, wide: 70, shape: 'cloud', colors: ['#ff8a5c', '#66c2a8', '#ffcf7a'],
      text: 'Home of the Pillars of Creation, towers of gas and dust several light years tall where new stars are forming.' },
    { name: 'Carina Nebula', kind: 'Star nursery', l: 287.6, b: -0.65, dist: 2350, size: 90, wide: 300, shape: 'cloud', colors: ['#ff7a5a', '#ffb27a', '#7f9dff'],
      text: 'Far larger and brighter than the Orion Nebula, but also much farther away. It holds Eta Carinae, a giant star that could explode as a supernova.' },
    { name: 'Crab Nebula', kind: 'Supernova remnant', l: 184.56, b: -5.78, dist: 2000, size: 3.4, wide: 11, shape: 'shell', colors: ['#6fb8ff', '#ff8f5a', '#ffe08a'],
      text: 'What is left of a star that people on Earth saw explode in the year 1054. A pulsar in the middle spins 30 times a second.' },
    { name: 'Helix Nebula', kind: 'Planetary nebula', l: 36.16, b: -57.12, dist: 200, size: 1.76, wide: 5.7, shape: 'shell', colors: ['#5ad0d8', '#ff7350', '#ff9a6a'],
      text: 'A dying star like the Sun, gently blowing its outer layers into space. Our Sun may look similar in about 7 billion years.' },
    { name: 'Cygnus X-1', kind: 'Black hole with a companion star', l: 71.33, b: 3.07, dist: 2220, size: 0.3, shape: 'hole',
      text: 'The first object widely accepted to be a black hole. It weighs about 21 Suns and pulls gas from the giant star beside it.' },
    { name: 'Hercules Cluster', kind: 'Globular cluster', l: 59.01, b: 40.91, dist: 7100, size: 22, wide: 145, shape: 'globular', colors: ['#ffe2b0', '#ffd08a'], far: true,
      text: 'Also called M13. Several hundred thousand very old stars packed in a ball. In 1974 people sent a radio message towards it.' },
    { name: 'Omega Centauri', kind: 'Globular cluster', l: 309.1, b: 14.97, dist: 5430, size: 26, wide: 150, shape: 'globular', colors: ['#ffe2b0', '#ffc98a'], far: true,
      text: 'The largest globular cluster in the Milky Way, with about 10 million stars. It may be the core of a small galaxy that ours swallowed.' },
    { name: 'Large Magellanic Cloud', kind: 'Neighbour galaxy', l: 280.47, b: -32.89, dist: 49600, size: 4300, wide: 32000, shape: 'galaxy', colors: ['#a9c0ff', '#ffb3c4', '#dfe6ff'], far: true,
      text: 'A small galaxy that orbits ours. From the southern half of Earth it looks like a piece broken off the Milky Way.' },
    { name: 'Small Magellanic Cloud', kind: 'Neighbour galaxy', l: 302.8, b: -44.3, dist: 62400, size: 2300, wide: 19000, shape: 'galaxy', colors: ['#a9c0ff', '#dfe6ff'], far: true,
      text: 'Another companion of the Milky Way. Its light has been travelling for about 200,000 years to reach us.' },
  ];

  // Extra stories for famous planets. Matched by name; several spellings are listed
  // because catalogues name them differently.
  const STORIES = [
    [['Proxima Centauri b', 'Proxima Cen b'], 'The nearest planet outside our Solar System. A spacecraft as fast as Voyager 1 would still need more than 70,000 years to get there.'],
    [['51 Peg b', '51 Pegasi b'], 'The first planet found around a star like the Sun, in 1995. It won its discoverers a Nobel Prize in 2019.'],
    [['TRAPPIST-1 e'], 'One of seven rocky worlds around a tiny red star. Its size and the warmth it receives are close to Earth\'s.'],
    [['HD 189733 b', 'HD 189733 A b'], 'A deep blue planet, but not because of oceans. Its winds blow at thousands of kilometres an hour and may carry a rain of molten glass.'],
    [['55 Cnc e', '55 Cancri e'], 'A year here lasts under 18 hours. The surface is probably an ocean of lava.'],
    [['Kepler-16 b', 'Kepler-16 (AB) b'], 'It circles two suns, like Tatooine in Star Wars. It was the first planet of its kind to be confirmed.'],
    [['Kepler-186 f'], 'The first Earth-sized planet found in the habitable zone of another star.'],
    [['Kepler-452 b'], 'It goes around a star like ours in 385 days, almost the same as our year. It is about 60% wider than Earth.'],
    [['K2-18 b'], 'The Webb telescope found methane and carbon dioxide in the air of K2-18 b. Scientists still debate what the planet is like.'],
    [['WASP-12 b'], 'It is so close to its star that it is being stretched into an egg shape and slowly swallowed.'],
    [['WASP-76 b'], 'So hot that iron turns to vapour on the day side, and may fall as iron rain on the night side.'],
    [['HR 8799 e'], 'One of four giant planets that astronomers have photographed directly, moving around their star year by year.'],
    [['HD 209458 b'], 'The first planet seen crossing in front of its star, and the first whose air was studied. Its atmosphere is leaking into space.'],
    [['TOI-700 d'], 'An Earth-sized planet in the habitable zone, found by the TESS space telescope.'],
    [['PSR B1257+12 c', 'PSR 1257+12 B'], 'It orbits a pulsar, the core of an exploded star. Planets here, found in 1992, were the first confirmed outside the Solar System.'],
  ];

  // Tour stops: where to go, and what to say there.
  const TOUR = [
    { go: 'galaxy', title: 'The Milky Way', text: 'Our home galaxy: 100 billion stars or more, in a disc about 100,000 light years wide.' },
    { go: 'Sagittarius A*', title: 'The centre', text: 'Everything turns around a black hole as heavy as 4 million Suns.' },
    { go: 'stars', title: 'Our neighbourhood', text: 'Each point is a real star at its real position. The orange ones have planets that we know of.' },
    { go: 'Solar System', title: 'The Solar System', text: 'Eight planets, one star, and us. Listen: each planet rings when it completes a lap.' },
    { go: 'Earth', title: 'Earth', text: 'The one world where we know there is life.' },
    { go: ['Proxima Cen b', 'Proxima Centauri b'], title: 'The planet next door', text: 'Proxima Centauri b is the closest exoplanet, 4.2 light years away.' },
    { go: ['TRAPPIST-1'], title: 'Seven Earth-sized worlds', text: 'All seven planets of TRAPPIST-1 would fit inside the orbit of Mercury. The green band is the habitable zone.' },
    { go: ['Kepler-16 b', 'Kepler-16 (AB) b'], title: 'A world with two suns', text: 'On Kepler-16 b you would see two sunsets every evening.' },
    { go: ['HD 189733 b', 'HD 189733 A b'], title: 'Where it may rain glass', text: 'A blue giant with fierce winds that may carry molten glass.' },
    { go: 'Orion Nebula', title: 'A star nursery', text: 'New stars, and probably new planets, are forming here right now.' },
    { go: 'galaxy', title: 'Be curious', text: 'Nearly every star probably has planets, and we have found only a few thousand. The rest are waiting for you.' },
  ];

  const api = { SOLAR, PLACES, STORIES, TOUR };
  if (typeof module !== 'undefined') module.exports = api; else Object.assign(root, api);
})(this);
