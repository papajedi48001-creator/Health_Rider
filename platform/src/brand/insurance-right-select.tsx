import { insuranceFilterOptions, type InsuranceItem } from '@/domain/delivery/insurance-right';

// Filters by a whole scheme (UC บัตรทอง) or by one HOSxP right under it (UC ผู้พิการ), with how many patients each has.
export function InsuranceRightSelect({ items, value, onChange }: { items: InsuranceItem[]; value: string; onChange: (value: string) => void }) {
  const options = insuranceFilterOptions(items);
  return (
    <label>
      สิทธิการรักษา
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">ทุกสิทธิ ({items.length} ราย)</option>
        {options.map((group) => (
          <optgroup key={group.group} label={group.label}>
            <option value={`group:${group.group}`}>{group.label} ทั้งหมด ({group.count} ราย)</option>
            {group.rights.map((right) => (
              <option key={right.code} value={`code:${right.code}`}>{right.name} ({right.count} ราย)</option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
