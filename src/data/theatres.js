const categories = {
  classic: { name: 'Classic', price: 250 },
  prime: { name: 'Prime', price: 360 },
  recliner: { name: 'Recliner', price: 540 },
};

const materials = {
  burgundy: { seat: '#a12e52', carpet: '#312331', wall: '#392a39', ceiling: '#16141d', trim: '#b8516d' },
  charcoal: { seat: '#435774', carpet: '#232737', wall: '#303349', ceiling: '#121522', trim: '#738cc4' },
  bronze: { seat: '#915043', carpet: '#312322', wall: '#3b302f', ceiling: '#201a20', trim: '#bb7769' },
};

function makeAuditorium(cinemaId, number, format, blocks, theme, rise) {
  const id = cinemaId + '-demo-' + number;
  const rows = blocks.map((section, rowIndex) => {
    const row = String.fromCharCode(65 + rowIndex);
    const category = rowIndex < 3 ? categories.classic : rowIndex < blocks.length - 1 ? categories.prime : categories.recliner;
    const spacing = category === categories.recliner ? 1.03 : 0.87;
    const aisleWidth = 0.68;
    const seatCount = section.reduce((sum, count) => sum + count, 0);
    const width = (seatCount - 1) * spacing + (section.length - 1) * aisleWidth;
    const elevation = rowIndex * rise;
    const z = rowIndex * 1.19;
    const seats = [];
    const aisles = [];
    for (const [blockIndex, count] of section.entries()) {
      for (let column = 0; column < count; column++) {
        const number = seats.length + 1;
        const x = number * spacing - spacing + blockIndex * aisleWidth - width / 2;
        seats.push({ id: row + number, row, number, category: category.name, price: category.price, position: [x, elevation, z] });
      }
      if (blockIndex < section.length - 1) aisles.push(seats.length);
    }
    return { id: row, seats, aisles, elevation, z };
  });
  const seats = rows.flatMap((row) => row.seats);
  const width = 2 * Math.max(...seats.map((seat) => Math.abs(seat.position[0]))) + 4;
  const depth = rows.at(-1).z + 10;
  const screenWidth = width - 3;
  const screenHeight = screenWidth / 2.2;
  const height = Math.max(6, rows.at(-1).elevation + 4.4, screenHeight + 1);
  return {
    id, screenId: 'Demo Screen ' + number, name: 'Demo Screen ' + number, format,
    capacity: seats.length, categories: Object.values(categories), seatCategories: Object.values(categories),
    seats, rows, aisles: rows.map(({ id, aisles }) => ({ row: id, afterSeats: aisles })),
    screen: { width: screenWidth, height: screenHeight, position: [0, screenHeight / 2 + .4, -5.15] },
    width, depth, height, rise, rowSpacing: 1.19, material: materials[theme], materials: materials[theme],
    interiorPhotos: [], model: null, verification: 'approximate', verificationStatus: 'approximate',
    procedural: { width, depth, height, rise, rowSpacing: 1.19 },
  };
}

function venue(id, name, area, address, screens) {
  return { id, name, area, address, auditoriums: screens.map((configuration, index) => makeAuditorium(id, index + 1, ...configuration)) };
}

export const cinemas = [
  venue('orion', 'PVR Orion Mall', 'Rajajinagar', 'Brigade Gateway, Dr. Rajkumar Road, Bengaluru', [
    ['2D', [[5, 5], [6, 6], [6, 6], [7, 7], [7, 7], [7, 7], [5, 5]], 'burgundy', 0.25],
    ['2D', [[4, 5, 4], [4, 6, 4], [4, 6, 4], [5, 6, 5], [5, 6, 5], [4, 5, 4]], 'charcoal', 0.27],
  ]),
  venue('nexus', 'PVR Nexus Koramangala', 'Koramangala', 'Nexus Mall, Adugodi Main Road, Bengaluru', [
    ['2D', [[4, 4], [5, 5], [6, 6], [6, 6], [6, 6], [4, 4]], 'charcoal', 0.24],
    ['2D', [[5, 5], [5, 5], [5, 5], [5, 6], [5, 6], [5, 6], [5, 6], [4, 4]], 'bronze', 0.26],
  ]),
  venue('garuda', 'INOX Garuda Mall', 'Magrath Road', '4th Floor, Garuda Mall, Magrath Road, Bengaluru', [
    ['2D', [[4, 6, 4], [4, 6, 4], [4, 7, 4], [4, 7, 4], [4, 7, 4], [4, 6, 4], [3, 5, 3]], 'bronze', 0.26],
    ['2D', [[4, 4], [4, 5], [4, 5], [4, 5], [4, 5], [3, 4]], 'burgundy', 0.24],
  ]),
  venue('mantri', 'INOX Mantri Square', 'Malleswaram', 'Mantri Square Mall, Sampige Road, Bengaluru', [
    ['2D', [[5, 5], [5, 6], [5, 6], [6, 6], [6, 6], [6, 6], [5, 5]], 'burgundy', 0.22],
    ['2D', [[3, 5, 3], [4, 5, 4], [4, 6, 4], [4, 6, 4], [4, 5, 4], [3, 4, 3]], 'charcoal', 0.28],
  ]),
];

const auditoriums = new Map(cinemas.flatMap((cinema) => cinema.auditoriums.map((room) => [room.id, room])));
export const getAuditorium = (id) => auditoriums.get(id);
