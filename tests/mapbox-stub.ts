class Marker {
  el: any
  constructor(el?: any) { this.el = el ?? {} }
  setLngLat() { return this }
  addTo() { return this }
  remove() {}
  getElement() { return this.el ?? {} }
}
class Map {
  handlers: Record<string, Function[]> = {}
  constructor() {
    setTimeout(() => this.emit('load', {}), 0)
  }
  emit(ev: string, payload: any) {
    ;(this.handlers[ev] ?? []).forEach((fn) => fn(payload))
  }
  on(ev: string, cb: Function) {
    ;(this.handlers[ev] = this.handlers[ev] ?? []).push(cb)
    return this
  }
  addControl() { return this }
  getCenter() { return { lng: -85.3097, lat: 35.0456 } }
  getZoom() { return 12.2 }
  getBearing() { return 0 }
  getPitch() { return 0 }
  isStyleLoaded() { return true }
  loaded() { return true }
  getStyle() { return { layers: [] } }
  addSource() {}
  addLayer() {}
  getSource() { return { setData() {} } }
  setStyle() { setTimeout(() => this.emit('style.load', {}), 0) }
  remove() {}
  resize() {}
  easeTo() {}
  flyTo() {}
  fitBounds() {}
  zoomIn() {}
  zoomOut() {}
}
const stub = { Map, Marker, AttributionControl: class {}, ScaleControl: class {}, accessToken: '' }
export default stub
export { Map, Marker }
