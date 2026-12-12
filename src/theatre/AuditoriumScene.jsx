import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, useCursor, useGLTF } from '@react-three/drei';
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { CanvasTexture, Color, Object3D, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const seatColors = { hovered: '#ffacc2', selected: '#f47b9b', held: '#a4635e', booked: '#353240' };
const paddingParts = [
  { size: [.64, .67, .18], offset: [0, .79, .28], tilt: -.12 },
  { size: [.63, .18, .65], offset: [0, .48, -.03], tilt: .045 },
];
const hardwareParts = [
  { size: [.13, .22, .67], offset: [-.35, .62, .01] },
  { size: [.13, .22, .67], offset: [.35, .62, .01] },
  { size: [.37, .40, .34], offset: [0, .24, .12] },
];

function Box({ size, position, color, glow, shadow = true, texture }) {
  return <mesh position={position} castShadow={shadow} receiveShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} map={texture} roughness={.85} emissive={glow || '#000000'} emissiveIntensity={glow ? 1.4 : 0} />
  </mesh>;
}

function InteriorPanel({ size, position, color, glow, roof = false }) {
  const rotation = roof ? [Math.PI / 2, 0, 0] : [0, Math.PI, 0];
  return <mesh position={position} rotation={rotation} receiveShadow>
    <planeGeometry args={size} />
    <meshStandardMaterial color={color} roughness={.82} emissive={glow || '#000000'} />
  </mesh>;
}

function ImportedShell({ url }) {
  const { scene } = useGLTF(url);
  const shell = useMemo(() => scene.clone(true), [scene]);
  useEffect(() => {
    shell.traverse((node) => {
      if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; }
    });
  }, [shell]);
  return <primitive object={shell} />;
}

function Room({ auditorium }) {
  const { width, depth, height, screen, material, rows } = auditorium;
  const last = rows.at(-1);
  const front = screen.position[2] - 1.25;
  const rear = front + depth;
  const doorwayTop = last.elevation + 2.3;
  const middle = (front + rear) / 2;
  const strips = Array.from({ length: Math.floor(depth / 2.25) }, (_, index) => front + 1 + index * 2.25);
  const carpet = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(64, 64);
    let seed = 31;
    for (let index = 0; index < pixels.data.length; index += 4) {
      seed = (1664525 * seed + 1013904223) >>> 0;
      const shade = 169 + (seed >>> 26);
      pixels.data.set([shade, shade, shade, 255], index);
    }
    context.putImageData(pixels, 0, 0);
    const texture = new CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(12, 8);
    return texture;
  }, []);
  useEffect(() => () => carpet.dispose(), [carpet]);
  return <>
    <Box size={[width, .24, depth]} position={[0, -.13, middle]} color={material.carpet} texture={carpet} />
    <InteriorPanel size={[width, depth]} position={[0, height, middle]} color={material.ceiling} roof />
    <Box size={[width, height, .22]} position={[0, height / 2, front]} color={material.wall} />
    {[-1, 1].map((side) => <group key={side}>
      <Box size={[.22, height, depth]} position={[side * width / 2, height / 2, middle]} color={material.wall} />
      <InteriorPanel size={[(width - 2.25) / 2, height]} position={[side * (width + 2.25) / 4, height / 2, rear]} color={material.wall} />
      {strips.map((z) => <group key={z}>
        <Box size={[.22, height - .25, .15]} position={[side * (width / 2 - .14), height / 2, z]} color={material.ceiling} />
        <Box size={[.09, 1.3, .04]} position={[side * (width / 2 - .27), 2.3, z]} color={material.trim} glow={material.trim} shadow={false} />
        <Box size={[.034, .035, 1.75]} position={[side * (width / 2 - .25), height - .65, z + .87]} color={material.trim} glow={material.trim} shadow={false} />
        <InteriorPanel size={[width / 2, .095]} position={[side * width / 4, height - .05, z]} color={material.trim} roof />
      </group>)}
    </group>)}
    <InteriorPanel size={[2.25, height - doorwayTop]} position={[0, (height + doorwayTop) / 2, rear]} color={material.wall} />
    <InteriorPanel size={[1.0, .20]} position={[0, doorwayTop + .12, rear - .14]} color="#65a487" glow="#417f66" />
    {rows.map((row, index) => {
      const depth = index === rows.length - 1 ? Math.max(1.19, rear - row.z + .57) : auditorium.rowSpacing;
      const z = row.z - auditorium.rowSpacing / 2 + depth / 2;
      return <group key={row.id}>
        <Box size={[width - .22, row.elevation + .17, depth]} position={[0, (row.elevation - .17) / 2, z]} color={material.carpet} texture={carpet} />
        {[-width / 2 + .64, ...row.aisles.map((after) => (row.seats[after - 1].position[0] + row.seats[after].position[0]) / 2), width / 2 - .64].map((x) =>
          <Box key={x} size={[.5, .025, .042]} position={[x, row.elevation + .023, row.z - .52]} color="#a389a0" glow="#c291a7" shadow={false} />)}
      </group>;
    })}
    <Box size={[2.2, .08, 2.1]} position={[0, last.elevation - .04, rear + 1]} color={material.carpet} />
  </>;
}

function Screen({ screen, trim }) {
  const picture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 460;
    const context = canvas.getContext('2d');
    const wash = context.createLinearGradient(0, 0, 1024, 460);
    wash.addColorStop(0, '#1b1726');
    wash.addColorStop(1, '#8b2c48');
    context.fillStyle = wash;
    context.fillRect(0, 0, 1024, 460);
    context.strokeStyle = '#f497b757';
    context.lineWidth = 2;
    for (const radius of [180, 205, 230, 255, 280]) {
      context.beginPath();
      context.arc(938, 100, radius, 0, Math.PI * 2);
      context.stroke();
    }
    context.fillStyle = '#fff0f6';
    context.textAlign = 'center';
    context.font = '700 82px sans-serif';
    context.fillText('popcorntime.', 512, 248);
    context.fillStyle = '#f2c5d4';
    context.font = '500 23px sans-serif';
    context.fillText('AUDITORIUM PREVIEW', 512, 301);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, []);
  useEffect(() => () => picture.dispose(), [picture]);
  return <group position={screen.position}>
    <Box size={[screen.width + .33, screen.height + .32, .19]} position={[0, 0, -.12]} color={trim} />
    <mesh>
      <planeGeometry args={[screen.width, screen.height]} />
      <meshBasicMaterial map={picture} toneMapped={false} />
    </mesh>
  </group>;
}

function SeatBatch({ part, seats, colors, onHover, onSelect, interactive, cup = false }) {
  const batch = useRef();
  const invalidate = useThree((state) => state.invalidate);
  const [width, height, depth] = part.size;
  const geometry = useMemo(() => new RoundedBoxGeometry(width, height, depth, 2, Math.min(width, height, depth) * .29), [width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useLayoutEffect(() => {
    const object = new Object3D();
    const color = new Color();
    seats.forEach(({ position }, index) => {
      object.position.set(...position);
      object.position.x += part.offset[0];
      object.position.y += part.offset[1];
      object.position.z += part.offset[2];
      object.rotation.x = part.tilt || 0;
      object.updateMatrix();
      batch.current.setMatrixAt(index, object.matrix);
      if (colors) batch.current.setColorAt(index, color.set(colors[index]));
    });
    batch.current.instanceMatrix.needsUpdate = true;
    if (batch.current.instanceColor) batch.current.instanceColor.needsUpdate = true;
    batch.current.computeBoundingSphere();
    invalidate();
  }, [seats, part, colors, invalidate]);

  const events = interactive ? {
    onPointerMove: (event) => {
      event.stopPropagation();
      onHover(seats[event.instanceId]?.id || null);
    },
    onPointerOut: () => onHover(null),
    onClick: (event) => {
      event.stopPropagation();
      if (event.delta < 5 && seats[event.instanceId]) onSelect(seats[event.instanceId].id);
    },
  } : {};
  return <instancedMesh ref={batch} args={[undefined, undefined, seats.length]} geometry={cup ? undefined : geometry} castShadow receiveShadow {...events}>
    {cup && <cylinderGeometry args={[.047, .038, .02, 10]} />}
    <meshStandardMaterial color={colors ? '#ffffff' : cup ? '#100f12' : '#201b20'} roughness={cup ? .45 : .78} />
  </instancedMesh>;
}

const cupHolder = { size: [.1, .03, .1], offset: [.35, .735, -.22] };

function CameraRig({ auditorium, command, reduced, onFinish }) {
  const { camera, gl, invalidate, size } = useThree();
  const controls = useRef();
  const look = useRef(new Vector3());
  const finish = useRef(onFinish);
  finish.current = onFinish;
  const [orbiting, setOrbiting] = useState(false);
  const hasOrbit = useRef(false);
  const last = auditorium.rows.at(-1);
  const rear = auditorium.screen.position[2] - 1.25 + auditorium.depth;
  const aspect = size.height ? size.width / size.height : 1;
  const overviewDepth = rear + 2.5 + Math.max(0, 1.35 - aspect) * 13;
  const preview = command.type === 'preview' ? auditorium.seats.find((seat) => seat.id === command.id) : null;

  useLayoutEffect(() => {
    if (command.type === 'ready') return;
    const roomTarget = [0, 1.05, Math.max(.1, last.z * .27)];
    const overview = [0, auditorium.height + 2.25, overviewDepth];
    const screenTarget = auditorium.screen.position;
    const aim = () => {
      camera.lookAt(look.current);
      invalidate();
    };
    function setPose(position, target) {
      camera.position.set(...position);
      look.current.set(...target);
      aim();
    }
    function complete() {
      if (!preview) {
        controls.current.target.copy(look.current);
        controls.current.update();
        hasOrbit.current = true;
        setOrbiting(true);
      }
      if (command.type === 'entrance') finish.current();
      invalidate();
    }
    if (hasOrbit.current) look.current.copy(controls.current.target);
    hasOrbit.current = false;
    setOrbiting(false);
    const eye = preview && [preview.position[0], preview.position[1] + 1.14, preview.position[2] - .19];
    const destination = eye || overview;
    const target = eye ? screenTarget : roomTarget;

    if (reduced || command.type === 'skip' || (command.type === 'overview' && !look.current.length())) {
      setPose(destination, target);
      complete();
      return;
    }

    const entryHeight = last.elevation + 1.58;
    if (command.type === 'entrance') setPose([0, entryHeight, rear + 1.85], [0, entryHeight - .1, last.z]);
    const timeline = gsap.timeline({ defaults: { ease: 'power2.inOut' }, onUpdate: aim, onComplete: complete });
    function travel(position, target, duration, at) {
      timeline.to(camera.position, { x: position[0], y: position[1], z: position[2], duration }, at);
      timeline.to(look.current, { x: target[0], y: target[1], z: target[2], duration }, at);
    }
    if (command.type === 'entrance') {
      travel([0, entryHeight, rear - .25], screenTarget, 1.2, 0);
      travel([0, entryHeight + .26, rear - 1], screenTarget, .8, 1.2);
      travel(overview, roomTarget, 1.05, 2);
    } else {
      travel(destination, target, .85, 0);
    }
    return () => timeline.kill();
  }, [auditorium, camera, command, invalidate, last, overviewDepth, preview, rear, reduced]);

  useEffect(() => {
    if (!preview) return;
    const element = gl.domElement;
    const center = new Vector3(...auditorium.screen.position);
    let lastPointer;
    let yaw = 0;
    let pitch = 0;
    function start(event) {
      lastPointer = [event.clientX, event.clientY];
      element.setPointerCapture(event.pointerId);
    }
    function turn(horizontal, vertical) {
      if (gsap.isTweening(camera.position)) return;
      yaw = Math.max(-.32, Math.min(.32, yaw + horizontal));
      pitch = Math.max(-.2, Math.min(.2, pitch + vertical));
      const direction = center.clone().sub(camera.position).normalize();
      direction.x += yaw;
      direction.y += pitch;
      look.current.copy(direction.add(camera.position));
      camera.lookAt(look.current);
      invalidate();
    }
    function move(event) {
      if (!lastPointer) return;
      turn((lastPointer[0] - event.clientX) * .003, (event.clientY - lastPointer[1]) * .003);
      lastPointer = [event.clientX, event.clientY];
    }
    function key(event) {
      const direction = { ArrowLeft: [-.045, 0], ArrowRight: [.045, 0], ArrowUp: [0, .04], ArrowDown: [0, -.04] }[event.key];
      if (!direction) return;
      event.preventDefault();
      turn(...direction);
    }
    function stop() { lastPointer = null; }
    element.setAttribute('tabindex', '0');
    element.setAttribute('aria-label', 'First-person view. Use arrow keys to look around.');
    element.addEventListener('keydown', key);
    element.addEventListener('pointerdown', start);
    element.addEventListener('pointermove', move);
    element.addEventListener('lostpointercapture', stop);
    return () => {
      element.removeAttribute('tabindex');
      element.removeAttribute('aria-label');
      element.removeEventListener('keydown', key);
      element.removeEventListener('pointerdown', start);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('lostpointercapture', stop);
    };
  }, [auditorium, camera, gl, invalidate, preview]);

  return <OrbitControls ref={controls} enabled={orbiting && !preview} enablePan={false} enableDamping
    minDistance={Math.max(7, last.z + 1.4)} maxDistance={Math.max(9, overviewDepth + 4)} minPolarAngle={.42} maxPolarAngle={1.37}
    minAzimuthAngle={-.32} maxAzimuthAngle={.32} />;
}

function Auditorium({ auditorium, seatStates, selected, command, reduced, onSelect, onHover, onFailure, onEntranceComplete }) {
  const [hovered, setHovered] = useState(null);
  const gl = useThree((state) => state.gl);
  const { screen, material, seats, width, height, depth } = auditorium;
  const interactive = command.type !== 'entrance' && command.type !== 'preview';
  useCursor(Boolean(hovered) && seatStates[hovered] === 'available' && interactive);
  useEffect(() => {
    const canvas = gl.domElement;
    canvas.addEventListener('webglcontextlost', onFailure);
    return () => canvas.removeEventListener('webglcontextlost', onFailure);
  }, [gl, onFailure]);
  const colors = useMemo(() => seats.map(({ id }) => {
    const state = selected.includes(id) ? 'selected' : seatStates[id];
    return hovered === id && state === 'available' ? seatColors.hovered : seatColors[state] || material.seat;
  }), [hovered, material.seat, seatStates, seats, selected]);
  function hover(id) { setHovered(id); onHover(id); }

  return <>
    <color attach="background" args={['#16110e']} />
    <ambientLight intensity={.58} color="#fde4cf" />
    <hemisphereLight args={['#d3b8ab', '#362333', 1.1]} />
    <directionalLight color="#ffd5a8" intensity={2.6} position={[0, height - .3, screen.position[2] + 1.7]} castShadow
      shadow-mapSize={[1024, 1024]} shadow-camera-left={-width / 2} shadow-camera-right={width / 2}
      shadow-camera-top={depth / 2} shadow-camera-bottom={-depth / 2} shadow-camera-far={depth * 1.35} shadow-normalBias={.045} />
    <pointLight color="#f8d09d" position={[0, height - .6, depth * .47]} intensity={38} distance={depth} />
    {auditorium.model ? <Suspense fallback={<Room auditorium={auditorium} />}><ImportedShell url={auditorium.model} /></Suspense> : <Room auditorium={auditorium} />}
    <Screen screen={screen} trim={material.trim} />
    {paddingParts.map((part, index) => <SeatBatch key={index} part={part} seats={seats} colors={colors} interactive={interactive} onHover={hover} onSelect={onSelect} />)}
    {hardwareParts.map((part, index) => <SeatBatch key={index} part={part} seats={seats} />)}
    <SeatBatch part={cupHolder} seats={seats} cup />
    <CameraRig auditorium={auditorium} command={command} reduced={reduced} onFinish={onEntranceComplete} />
  </>;
}

export default function AuditoriumScene(props) {
  return <Canvas shadows dpr={[1, 1.5]} frameloop="demand" camera={{ fov: 54, near: .045, far: 85, position: [0, 2, 12] }}
    gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}>
    <Auditorium {...props} />
  </Canvas>;
}
