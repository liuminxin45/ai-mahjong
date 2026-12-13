import * as THREE from 'three';

const pearl = 0xfff4d9, ink = 0x292239;
const palettes = {
  panda: { coat: 0xfff9e9, accent: 0x28263d, scarf: 0x00a68d, phase: 0.7 },
  cat:   { coat: 0xffe3ae, accent: 0xe58a32, scarf: 0xe9534c, phase: 1.8 },
  fox:   { coat: 0xfc6533, accent: 0x762f32, scarf: 0x307bbd, phase: 3.0 },
};
const sphere = new THREE.SphereGeometry(1, 24, 16);
const bead = new THREE.SphereGeometry(1, 14, 10);
const ear = sphere.clone();
const pos = ear.attributes.position;
for (let i = 0; i < pos.count; i++) {
  const taper = 1 - pos.getY(i) * 0.6;
  pos.setXYZ(i, pos.getX(i) * taper, pos.getY(i), pos.getZ(i) * taper);
}
ear.computeVertexNormals();
const mouthShape = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
  [-.12, 0], [-.072, -.037], [0, 0], [.072, -.037], [.12, 0],
].map(([x, y]) => new THREE.Vector3(x, y, 0))), 16, .014, 6);
const materials = new Map();
function clay(color) {
  if (!materials.has(color)) materials.set(color,
    new THREE.MeshPhongMaterial({ color, specular: 0x1b1721, shininess: 21 }));
  return materials.get(color);
}
function part(parent, color, x, y, z, w, h, d, angle = 0, geo = w < .16 ? bead : sphere) {
  const mesh = new THREE.Mesh(geo, clay(color));
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.rotation.z = angle;
  parent.add(mesh);
  return mesh;
}

// Origin on the seat, nose along +Z. Keep head motion independent of both paws.
export function makeMascot(kind) {
  const { coat, accent, scarf, phase } = palettes[kind];
  const panda = kind === 'panda', cat = kind === 'cat';
  const seat = new THREE.Group(), head = new THREE.Group(), eyes = [];
  seat.add(head);
  head.position.y = 1.11;
  part(seat, panda ? accent : coat, 0, .33, 0, .63, .4, .5);
  part(seat, pearl, 0, .23, .26, .42, .26, .29);
  part(seat, scarf, 0, .55, .02, .705, .175, .615, -.07);
  part(seat, scarf, .43, .38, .41, .125, .251, .093, .59);
  part(seat, 0x944922, 0, .408, .601, .057, .09, .051);
  part(seat, 0xffb421, 0, .332, .648, .123, .116, .118);
  part(seat, 0x813521, 0, .31, .76, .031, .03, .011);
  part(seat, pearl, -.046, .385, .742, .022, .019, .01);

  part(head, coat, 0, 0, 0, .87, .675, .702);
  for (const side of [-1, 1]) {
    const x = side;
    part(seat, panda ? accent : pearl, x * .551, .226, .561, .213, .192, .231, x * .23);
    for (const offset of [-.044, .044]) {
      part(seat, panda ? 0x171528 : 0xe7b791, x * .551 + offset, .219, .787, .009, .052, .008);
    }
    if (panda) {
      part(head, accent, x * .595, .492, -.04, .257, .259, .18);
      part(head, 0x67445a, x * .595, .485, .072, .147, .144, .084);
      part(head, accent, x * .35, -.038, .585, .216, .272, .096, -x * .58)
        .rotation.y = x * .38;
    } else {
      const tip = cat && x < 0 ? ink : cat ? accent : coat;
      part(head, tip, x * .575, .496, -.012, .276, .445, .211, -x * .42, ear);
      part(head, cat ? 0xf5907c : 0xffc29e, x * .599, .516, .113, .169, .289, .125, -x * .42, ear);
      if (cat) {
        part(head, tip, x * .516, .374, .233, .298, .177, .25, -x * .59);
        for (const i of [-1, 1]) {
          part(head, 0x7f4939, x * .755, -.185 + i * .057, .379, .16, .015, .016, x * i * .21);
        }
      } else {
        // A pair of swept cream cheeks and two small pale brows.
        part(head, pearl, x * .392, -.243, .384, .49, .245, .222, x * .28)
          .rotation.y = x * .43;
        part(head, pearl, x * .304, .229, .612, .102, .049, .036, -x * .22)
          .rotation.y = x * .36;
      }
    }
    part(head, 0xff8b88, x * .518, -.166, panda ? .554 : .56, .11, .057, .039)
      .rotation.y = x * .57;
    const eye = new THREE.Group();
    eye.position.set(x * .339, .01, panda ? .683 : .646);
    eye.rotation.y = x * .35;
    head.add(eye);
    eyes.push(eye);
    part(eye, 0x211829, 0, 0, 0, .098, .123, .056);
    part(eye, 0xffffff, -.026, .047, .047, .032, .035, .014);
    part(eye, 0xffddb3, .026, -.053, .047, .014, .014, .006);
    part(head, pearl, x * .093, -.142, .65, .173, .125, .09);
  }
  part(head, cat ? 0xc8554c : ink, 0, -.087, .74, .079, .051, .047);
  const smile = part(head, ink, 0, -.16, .751, 1, 1, 1, 0, mouthShape);
  const mouth = part(head, 0x60293b, 0, -.208, .74, .089, .082, .025);
  const tongue = part(head, 0xff8386, 0, -.245, .76, .056, .033, .011);
  if (panda) {
    part(head, 0x448832, .002, .706, .055, .029, .119, .024, -.18);
    part(head, 0x6ac438, -.139, .819, .05, .091, .231, .054, 1.2, ear);
    part(head, 0xa6de38, .164, .879, .048, .102, .216, .069, -.82, ear);
  } else if (cat) {
    for (const i of [-1, 0, 1]) {
      part(head, accent, .127 * i, .47, .478, .04, .118, .039, -.18 * i)
        .rotation.x = -.7;
    }
  } else {
    part(head, coat, -.021, .63, .064, .087, .184, .089, .84, ear);
    part(head, coat, .094, .613, .072, .079, .149, .085, -.52, ear);
  }
  seat.userData.update = (seconds, speaking = false) => {
    const t = seconds + phase, talk = speaking ? (1 + Math.sin(23 * t)) / 2 : 0;
    const blink = Math.min(1, .09 + 13 * Math.abs(t % 3.71 - 1.34));
    for (const eye of eyes) eye.scale.y = blink;
    head.position.y = 1.11 + .016 * Math.sin(2.6 * t) + talk * .042;
    head.rotation.z = .035 * Math.sin(1.63 * t);
    head.rotation.x = -.055 + .02 * Math.sin(2 * t) - talk * .065;
    smile.visible = !speaking;
    mouth.visible = tongue.visible = speaking;
    mouth.scale.y = .04 + talk * .048;
    tongue.position.y = -.22 - .022 * talk;
  };
  seat.userData.update(0);
  return seat;
}
