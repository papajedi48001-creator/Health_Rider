import { insuranceGroupLabels, insuranceLabel, type InsuranceGroup } from '@/domain/delivery/insurance-right';

// A patient's insurance right as a small coloured pill: the colour is the scheme, the text the HOSxP right name.
export function InsuranceChip({ group, code = null, name = null, short = false }: { group: InsuranceGroup; code?: string | null; name?: string | null; short?: boolean }) {
  const text = short ? insuranceGroupLabels[group] : insuranceLabel({ code, name });
  return <span className={`chip ins-chip ins-${group}`} title={code ? `สิทธิ ${code}${name ? ` ${name}` : ''}` : undefined}>{text}</span>;
}
