// A patient's insurance right (สิทธิการรักษา) for a visit, read from HOSxP ovst.pttype and named by the pttype table.
// Rights are summarised by scheme, so reports read "UC บัตรทอง" rather than dozens of local pttype codes.
export const insuranceGroups = ['uc', 'ofc', 'sss', 'lgo', 'other', 'unknown'] as const;
export type InsuranceGroup = (typeof insuranceGroups)[number];

// A stored or requested group name, or null when it is not one.
export function insuranceGroupParam(value: string | null): InsuranceGroup | null {
  return value && (insuranceGroups as readonly string[]).includes(value) ? value as InsuranceGroup : null;
}

export const insuranceGroupLabels: Record<InsuranceGroup, string> = {
  uc: 'UC บัตรทอง',
  ofc: 'ข้าราชการ',
  sss: 'ประกันสังคม',
  lgo: 'อปท.',
  other: 'อื่น ๆ',
  unknown: 'ไม่ทราบสิทธิ',
};

// hipdata_code is the NHSO scheme code HOSxP keeps on each pttype; when it is blank the name decides.
const schemeCodes: Record<string, InsuranceGroup> = {
  UCS: 'uc', WEL: 'uc', DIS: 'uc',
  OFC: 'ofc', BKK: 'ofc', BMT: 'ofc', SRT: 'ofc', PVT: 'ofc',
  SSS: 'sss', SSI: 'sss',
  LGO: 'lgo',
};

export function insuranceGroupOf(code: string | null, name: string | null, schemeCode: string | null): InsuranceGroup {
  if (!code && !name) return 'unknown';
  const scheme = schemeCodes[(schemeCode ?? '').trim().toUpperCase()];
  if (scheme) return scheme;
  const text = (name ?? '').replace(/\s+/g, '');
  if (/ประกันสังคม|SSS/i.test(text)) return 'sss';
  if (/อปท|ท้องถิ่น|LGO/i.test(text)) return 'lgo';
  if (/ข้าราชการ|เบิกได้|เบิกจ่ายตรง|รัฐวิสาหกิจ|OFC/i.test(text)) return 'ofc';
  if (/UC|บัตรทอง|หลักประกัน|30บาท|ผู้สูงอายุ|เด็ก|ผู้พิการ|ทหารผ่านศึก|อสม/i.test(text)) return 'uc';
  return 'other';
}

export type InsuranceRight = { code: string | null; name: string | null; group: InsuranceGroup };

export function insuranceLabel(right: { code: string | null; name: string | null }): string {
  if (right.name) return right.name;
  if (right.code) return `สิทธิ ${right.code}`;
  return insuranceGroupLabels.unknown;
}
