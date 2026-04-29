import { describe, expect, it } from 'vitest'
import { formatQuantity, formatUsd } from '../../src/utils/format'

describe('formatUsd', () => {
  it('renders representative inputs deterministically', () => {
    const cases: Array<[string, ReturnType<typeof formatUsd>]> = [
      ['null', formatUsd(null)],
      ['undefined', formatUsd(undefined)],
      ['NaN', formatUsd(Number.NaN)],
      ['zero', formatUsd(0)],
      ['sub-cent (SHIB-like)', formatUsd(0.00002345)],
      ['under one dollar', formatUsd(0.4321)],
      ['typical', formatUsd(60123.45)],
      ['negative', formatUsd(-12.5)],
      ['large compact', formatUsd(1_250_000_000, { compact: true })],
    ]
    expect(Object.fromEntries(cases)).toMatchSnapshot()
  })
})

describe('formatQuantity', () => {
  it('formats common quantities', () => {
    const cases: Array<[string, ReturnType<typeof formatQuantity>]> = [
      ['integer', formatQuantity(1234)],
      ['fractional', formatQuantity(0.25)],
      ['8-decimal precision', formatQuantity(0.12345678)],
      ['rounds at 9th decimal', formatQuantity(0.123456789)],
    ]
    expect(Object.fromEntries(cases)).toMatchSnapshot()
  })
})
