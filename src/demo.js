/**
 * 演示连接器：不连任何编辑器，用内置数据跑完整校验流程。
 *
 * 用途：
 *  - `lceda-forge check --demo` 可在没有装 EDA 的机器/CI 上复现完整输出；
 *  - 演示视频里可以稳定展示「全绿」与「有违规」两种状态；
 *  - 测试用例用它做确定性断言。
 */
const PASS_DATA = {
  drc: { domain: 'pcb', count: 0, violations: [] },
  netlist: {
    netlistText: '(\nGND\nR1-1 C1-2\n)\n(\nVCC\nR1-2 U1-1\n)\n(\nSIG\nU1-2\n)\n',
    pcbNets: ['GND', 'VCC', 'SIG'],
  },
  bom: {
    text: 'No.\tQuantity\tComment\tDesignator\tFootprint\tValue\tManufacturer Part\tManufacturer\tSupplier Part\tSupplier\n'
      + '1\t2\t1kΩ\tR1,R2\tR0603\t1kΩ\t0603WAF1001T5E\tUNI-ROYAL\tC21190\tLCSC\n'
      + '2\t1\t100nF\tC1\tC0603\t100nF\tCC0603KRX7R9BB104\tYAGEO\tC14663\tLCSC\n',
  },
}

const FAIL_DATA = {
  drc: {
    domain: 'pcb',
    count: 2,
    violations: [
      { rule: 'Clearance', type: 'spacing', message: '铜皮间距 3.2mil < 6mil', primitives: ['L10', 'L11'] },
      { rule: 'BoardOutline', type: 'outline', message: '板框未闭合', primitives: ['POLY1'] },
    ],
  },
  netlist: {
    netlistText: '(\nGND\nR1-1 C1-2\n)\n(\nVCC\nR1-2 U1-1\n)\n(\nSIG\nU1-2\n)\n(\nMID\nR3-1\n)\n',
    pcbNets: ['GND', 'VCC', 'SIG', 'ORPHAN'],
  },
  bom: {
    text: 'No.\tQuantity\tComment\tDesignator\tFootprint\tValue\tManufacturer Part\tManufacturer\tSupplier Part\tSupplier\n'
      + '1\t2\t1kΩ\tR1,R2\tR0603\t1kΩ\t0603WAF1001T5E\tUNI-ROYAL\tC21190\tLCSC\n'
      + '2\t1\t100nF\tC1\tC0603\t100nF\tCC0603KRX7R9BB104\tYAGEO\t\tLCSC\n',
  },
}

export class DemoConnector {
  constructor({ scenario = 'pass' } = {}) {
    this.scenario = scenario === 'fail' ? 'fail' : 'pass'
    this.tier = 'demo'
  }

  async doctor() {
    return { ok: true, tier: 'demo', version: 'demo-1.0', sessions: 1, sessionId: 'demo-session', error: '' }
  }

  async invoke(code) {
    const data = this.scenario === 'fail' ? FAIL_DATA : PASS_DATA
    const text = String(code ?? '')
    if (/pcb_Drc|sch_Drc/.test(text)) return { ok: true, result: JSON.stringify(data.drc), tier: 'demo' }
    if (/getNetlistFile/.test(text)) return { ok: true, result: JSON.stringify(data.netlist), tier: 'demo' }
    if (/getBomFile/.test(text)) return { ok: true, result: JSON.stringify(data.bom), tier: 'demo' }
    return { ok: false, error: `演示模式不支持该操作：${text.slice(0, 60)}`, tier: 'demo' }
  }

  close() { /* nothing to close */ }
}
