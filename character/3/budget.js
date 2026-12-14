// Showroom pixel budget. The clock for the body and the chosen geometry
// density stay independent of the drawing buffer. Downshift on repeated
// misses, upshift only after several consecutive stable windows.
export class PixelBudget {
  constructor() {
    this.enabled = true
    this.scale = 1
    this.sum = 0
    this.count = 0
    this.good = 0
  }
  change(enabled) {
    this.enabled = enabled
    this.scale = 1
    this.sum = 0
    this.count = 0
    this.good = 0
  }
  observe(ms) {
    if (!this.enabled || ms <= 0) return false
    this.sum += Math.min(200, ms)
    if (++this.count < 24) return false
    const mean = this.sum / this.count
    this.count = 0
    this.sum = 0
    const previous = this.scale
    if (mean > 31) {
      this.scale = Math.max(0.5, this.scale * (mean > 55 ? 0.69 : 0.84))
      this.good = 0
    } else if (mean < 18.5) {
      if (++this.good >= 5) {
        this.scale = Math.min(1, this.scale + 0.08)
        this.good = 0
      }
    } else this.good = 0
    return previous !== this.scale
  }
  ratio(dpr, w, h, cap) {
    const ceiling = Math.min(dpr, Math.sqrt(cap / (w * h)))
    return Math.min(ceiling, Math.max(0.75, ceiling * this.scale))
  }
}
