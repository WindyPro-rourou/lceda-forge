/**
 * 测试夹具：可配置的 Mock 连接器（不连 EDA，确定性返回）。
 * 所有 api 类校验都通过 `invoke(code)` 与编辑器交互，这里按代码特征返回预设数据。
 */
export function makeMock({ drc = [], netlistText = '', pcbNets = [], bomText = '' } = {}) {
  return {
    tier: 'mock',
    async doctor() { return { ok: true, tier: 'mock', version: 'mock-1' } },
    async invoke(code) {
      const text = String(code ?? '')
      if (/Drc\.check/.test(text)) {
        return {
          ok: true,
          result: JSON.stringify({
            domain: 'pcb',
            count: drc.length,
            violations: drc,
          }),
          tier: 'mock',
        }
      }
      if (/getNetlistFile/.test(text)) {
        return { ok: true, result: JSON.stringify({ netlistText, pcbNets }), tier: 'mock' }
      }
      if (/getBomFile/.test(text)) {
        return { ok: true, result: JSON.stringify({ text: bomText }), tier: 'mock' }
      }
      return { ok: false, error: `mock 未实现：${text.slice(0, 60)}`, tier: 'mock' }
    },
    close() {},
  }
}

/** 一个「全部合格」的默认 mock。 */
export function makeHealthyMock() {
  return makeMock({
    drc: [],
    netlistText: '(\nGND\nR1-1 C1-2\n)\n(\nVCC\nR1-2 U1-1\n)\n',
    pcbNets: ['GND', 'VCC'],
    bomText: 'No.\tQuantity\tComment\tDesignator\tFootprint\tValue\tManufacturer Part\tManufacturer\tSupplier Part\tSupplier\n'
      + '1\t2\t1kΩ\tR1,R2\tR0603\t1kΩ\t0603WAF1001T5E\tUNI-ROYAL\tC21190\tLCSC\n',
  })
}
