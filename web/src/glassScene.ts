import { Group, PerspectiveCamera, Scene } from 'three'
import { CSS3DObject, CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js'

// Each panel occupies a different depth. DOM faces keep the document sharp at
// any pixel density, and the same content remains available without WebGL.
export function mountCards(host: HTMLElement, panels: HTMLElement[]) {
  const camera = new PerspectiveCamera(36, 1, 1, 3000)
  const renderer = new CSS3DRenderer()
  const scene = new Scene()
  const stack = new Group()
  scene.add(stack)
  const pose = [
    [34, 20, -72, -0.105],
    [0, 0, 0, 0.035],
    [-88, 181, 72, 0.045],
    [86, -180, 98, -0.04],
  ]
  const objects = panels.map((panel, i) => {
    const face = new CSS3DObject(panel)
    const [x, y, z, roll] = pose[i]
    face.position.set(x, y, z)
    face.rotation.z = roll
    stack.add(face)
    return face
  })
  renderer.domElement.className = 'glass-render'
  host.appendChild(renderer.domElement)
  host.classList.add('is-rendered')
  function size() {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.position.z = h / (2 * Math.tan(Math.PI / 10))
    camera.updateProjectionMatrix()
    stack.scale.setScalar(Math.min(w / 590, h / 520))
    renderer.render(scene, camera)
  }
  let tx = 0,
    ty = 0,
    x = 0,
    y = 0,
    frame = 0
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  function draw() {
    x += (tx - x) * 0.105
    y += (ty - y) * 0.105
    stack.rotation.set(0.045 + y * 0.105, -0.16 + x * 0.2, -0.015)
    host.style.setProperty('--glint', 40 + x * 42 + '%')
    renderer.render(scene, camera)
    frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.002 ? requestAnimationFrame(draw) : 0
  }
  const move = (e: PointerEvent) => {
    if (reduce.matches || e.pointerType === 'touch') return
    const rect = host.getBoundingClientRect()
    tx = Math.max(-1, Math.min(1, (2 * (e.clientX - rect.left)) / rect.width - 1))
    ty = Math.max(-1, Math.min(1, (2 * (e.clientY - rect.top)) / rect.height - 1))
    if (!frame) draw()
  }
  const reset = () => {
    tx = ty = 0
    if (!frame) draw()
  }
  const observer = new ResizeObserver(size)
  observer.observe(host)
  size()
  draw()
  const area = host.parentElement!
  area.addEventListener('pointermove', move)
  area.addEventListener('pointerleave', reset)
  reduce.addEventListener('change', reset)
  return () => {
    observer.disconnect()
    cancelAnimationFrame(frame)
    area.removeEventListener('pointermove', move)
    area.removeEventListener('pointerleave', reset)
    reduce.removeEventListener('change', reset)
    stack.remove(...objects)
    renderer.domElement.remove()
    host.classList.remove('is-rendered')
    host.append(...panels)
  }
}
