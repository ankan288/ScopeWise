import { paintHorizon } from './horizon'

self.onmessage = ({data}) => {
  const {width, height, scale, generation} = data
  const canvas = new OffscreenCanvas(1,1)
  for (const day of [false,true]) {
    paintHorizon(canvas, day, width, height, scale)
    const bitmap = canvas.transferToImageBitmap()
    self.postMessage({day, generation, bitmap}, {transfer:[bitmap]})
  }
}
