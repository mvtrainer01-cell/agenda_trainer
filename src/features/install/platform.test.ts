import { describe, expect, it } from 'vitest'
import { detectPlatform } from './platform'

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
  ipadOs: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0',
}

describe('detectPlatform', () => {
  it('iPhone no Safari', () => {
    expect(detectPlatform(UA.iphoneSafari, 5)).toEqual({ platform: 'ios', isMobile: true, isIosSafari: true })
  })
  it('iPhone no Chrome não é Safari', () => {
    expect(detectPlatform(UA.iphoneChrome, 5).isIosSafari).toBe(false)
  })
  it('iPad (iPadOS se identifica como Mac, mas tem toque)', () => {
    expect(detectPlatform(UA.ipadOs, 5)).toMatchObject({ platform: 'ios', isMobile: true })
    expect(detectPlatform(UA.ipadOs, 0)).toMatchObject({ platform: 'other', isMobile: false })
  })
  it('Android', () => {
    expect(detectPlatform(UA.android, 5)).toMatchObject({ platform: 'android', isMobile: true })
  })
  it('computador não mostra a etiqueta', () => {
    expect(detectPlatform(UA.windows, 0)).toMatchObject({ platform: 'other', isMobile: false })
  })
})
