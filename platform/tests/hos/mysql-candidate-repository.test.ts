import { beforeEach, expect, test, vi } from 'vitest';

beforeEach(() => clearVillageNameCache());
import { clearVillageNameCache, MysqlHosCandidateRepository, registeredAddress } from '@/hos/mysql-candidate-repository';

test('maps a legacy HOSxP row into a read-only candidate DTO', async () => {
  const repository = new MysqlHosCandidateRepository({
    execute: async () => [
      [
        {
          visit_number: 'VN-TEST-001',
          hn: 'HN-TEST-001',
          patient_name: Buffer.from('ทดสอบ', 'utf8'),
          patient_age: 64,
          telephone: '0800000000',
          house_number: '35',
          subdistrict_code: '470907',
          subdistrict_name: 'ต.ปลาโหล',
          village_code: '1',
        },
      ],
    ],
  }, ['100001']);

  await expect(repository.eligibleFor(new Date('2026-10-01T00:00:00.000Z'))).resolves.toEqual([
    {
      visitNumber: 'VN-TEST-001',
      hn: 'HN-TEST-001',
      patientName: 'ทดสอบ',
      patientAge: 64,
      telephone: '0800000000',
      deliveryAddress: '35 หมู่ 1 ต.ปลาโหล',
      subdistrictCode: '470907',
      subdistrictName: 'ต.ปลาโหล',
      villageCode: '01',
      pttype: null,
      pttypeName: null,
      insuranceGroup: 'unknown',
    },
  ]);
});

test('reads the visit insurance right and names it from the pttype table', async () => {
  const execute = vi.fn(async (sql: string): Promise<[unknown, ...unknown[]]> => {
    if (sql.includes('FROM pttype')) return [[{ pttype: '10', name: 'UC ในเขต (ท)', hipdata_code: 'UCS' }, { pttype: 'A7', name: Buffer.from('ประกันสังคม ในเครือข่าย'), hipdata_code: null }]];
    if (sql.includes('hosp_moo_control')) return [[]];
    return [[
      { visit_number: 'VN1', hn: 'HN1', patient_name: 'ก', patient_age: 60, telephone: null, house_number: '1', subdistrict_code: '470907', subdistrict_name: null, village_code: '1', pttype: '10' },
      { visit_number: 'VN2', hn: 'HN2', patient_name: 'ข', patient_age: 60, telephone: null, house_number: '1', subdistrict_code: '470907', subdistrict_name: null, village_code: '1', pttype: 'A7' },
      { visit_number: 'VN3', hn: 'HN3', patient_name: 'ค', patient_age: 60, telephone: null, house_number: '1', subdistrict_code: '470907', subdistrict_name: null, village_code: '1', pttype: 'ZZ' },
    ]];
  });
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);
  const candidates = await repository.eligibleFor(new Date('2026-10-01T00:00:00.000Z'));
  expect(candidates.map(({ pttype, pttypeName, insuranceGroup }) => ({ pttype, pttypeName, insuranceGroup }))).toEqual([
    { pttype: '10', pttypeName: 'UC ในเขต (ท)', insuranceGroup: 'uc' },
    { pttype: 'A7', pttypeName: 'ประกันสังคม ในเครือข่าย', insuranceGroup: 'sss' },
    { pttype: 'ZZ', pttypeName: null, insuranceGroup: 'other' },
  ]);
  expect(String(execute.mock.calls[0]?.[0])).toContain('LEFT JOIN ovst AS v ON v.vn = o.vn');
});

test('names rights without hipdata_code on installs that lack the column', async () => {
  const execute = vi.fn(async (sql: string): Promise<[unknown, ...unknown[]]> => {
    if (sql.includes('hipdata_code')) throw new Error("Unknown column 'hipdata_code'");
    if (sql.includes('FROM pttype')) return [[{ pttype: '11', name: 'ข้าราชการ เบิกจ่ายตรง' }]];
    return [[]];
  });
  const names = await new MysqlHosCandidateRepository({ execute }, ['100001']).pttypes();
  expect(names.get('11')).toEqual({ name: 'ข้าราชการ เบิกจ่ายตรง', schemeCode: null });
});

test('queries HOSxP with the Thai visit date', async () => {
  const execute = vi.fn().mockResolvedValue([[]]);
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  await repository.eligibleFor(new Date('2026-10-13T18:30:00.000Z'));

  expect(execute).toHaveBeenCalledWith(expect.any(String), ['100001', '2026-10-14']);
});

// HOSxP tmbpart repeats across districts, so zones key on the full province+district+subdistrict code.
test('reads the subdistrict as the full HOSxP address code', async () => {
  const execute = vi.fn().mockResolvedValue([[]]);
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  await repository.eligibleFor(new Date('2026-10-13T18:30:00.000Z'));

  expect(execute.mock.calls[0]?.[0]).toContain('CONCAT(p.chwpart, p.amppart, p.tmbpart) AS subdistrict_code');
});

// HOSxP keeps the title (นาย, นาง, ด.ช.) in pname; it joins the first name as written on Thai labels, and a missing title drops out.
test('reads the patient name with its title', async () => {
  const execute = vi.fn().mockResolvedValue([[]]);
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  await repository.eligibleFor(new Date('2026-10-13T18:30:00.000Z'));

  expect(execute.mock.calls[0]?.[0]).toContain("CONCAT_WS(' ', CONCAT(COALESCE(p.pname, ''), p.fname), p.lname) AS patient_name");
});

test('looks up current names with their title and registered address by HN', async () => {
  const execute = vi.fn()
    .mockResolvedValueOnce([[{
      hn: '610074046', patient_name: Buffer.from('นางละไม สิมพานดง', 'utf8'),
      house_number: '402', village_code: '18', subdistrict_code: '470601', subdistrict_name: Buffer.from('ต.วาริชภูมิ อ.วาริชภูมิ จ.สกลนคร', 'utf8'),
    }]])
    .mockResolvedValueOnce([[{ subdistrict_code: '470601', village_code: '18', village_name: 'ดาดโพนไผ่' }]]);
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  await expect(repository.patients(['610074046', '450003368'])).resolves.toEqual(new Map([
    ['610074046', { name: 'นางละไม สิมพานดง', address: '402 หมู่ 18 บ้านดาดโพนไผ่ ต.วาริชภูมิ อ.วาริชภูมิ จ.สกลนคร' }],
  ]));
  expect(execute.mock.calls[0]?.[0]).toContain("CONCAT_WS(' ', CONCAT(COALESCE(p.pname, ''), p.fname), p.lname) AS patient_name");
  expect(execute.mock.calls[0]?.[0]).toContain('WHERE p.hn IN (?, ?)');
  expect(execute.mock.calls[0]?.[0]).not.toContain('informaddr');
  expect(execute.mock.calls[0]?.[1]).toEqual(['610074046', '450003368']);
  await expect(repository.patients([])).resolves.toEqual(new Map());
  expect(execute).toHaveBeenCalledTimes(2);
});

// informaddr is the contact person's address. A label printed from it sent a parcel for a patient registered at
// 402 หมู่ 18 ต.วาริชภูมิ to 35 หมู่ 7 ต.นิคมน้ำอูน, where HOSxP's own slip showed the registered address.
test('the delivery address is the patient registered address HOSxP prints, never the contact person address', async () => {
  const execute = vi.fn().mockResolvedValue([[]]);
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  await repository.eligibleFor(new Date('2026-10-13T18:30:00.000Z'));

  const sql = String(execute.mock.calls[0]?.[0]);
  expect(sql).not.toContain('informaddr');
  expect(sql).toContain('p.addrpart AS house_number');
  expect(sql).toContain('p.moopart AS village_code');
  expect(sql).toContain('t.full_name AS subdistrict_name');
});

test('builds the address from house number, village number and subdistrict, dropping blank parts', () => {
  const subdistrict = 'ต.วาริชภูมิ อ.วาริชภูมิ จ.สกลนคร';
  expect(registeredAddress({ house_number: '402', village_code: '18', subdistrict_name: subdistrict })).toBe(`402 หมู่ 18 ${subdistrict}`);
  expect(registeredAddress({ house_number: Buffer.from(' 12/3 ', 'utf8'), village_code: '07', subdistrict_name: subdistrict })).toBe(`12/3 หมู่ 7 ${subdistrict}`);
  expect(registeredAddress({ house_number: '9', village_code: '0', subdistrict_name: subdistrict })).toBe(`9 ${subdistrict}`);
  expect(registeredAddress({ house_number: null, village_code: null, subdistrict_name: null })).toBe('');
});

test('lists HOSxP villages once per normalised code with their visit counts', async () => {
  const execute = vi.fn().mockResolvedValue([[
    { subdistrict_code: '470603', village_code: '6', subdistrict_name: Buffer.from('ต.ปลาโหล', 'utf8'), visits: 40 },
    { subdistrict_code: '470603', village_code: '06', subdistrict_name: 'ต.ปลาโหล', visits: '8' },
    { subdistrict_code: '470602', village_code: '1', subdistrict_name: null, visits: 3 },
    { subdistrict_code: null, village_code: '1', subdistrict_name: null, visits: 9 },
  ]]);
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  await expect(repository.villagesSince(new Date('2026-07-16T00:00:00.000Z'))).resolves.toEqual([
    { subdistrictCode: '470602', villageCode: '01', subdistrictName: null, visits: 3 },
    { subdistrictCode: '470603', villageCode: '06', subdistrictName: 'ต.ปลาโหล', visits: 48 },
  ]);
  expect(execute).toHaveBeenCalledWith(expect.stringContaining('LEFT JOIN thaiaddress'), ['100001', '2026-07-16']);
});

test('lists eligible visits between two Thai dates with the date read as text', async () => {
  const execute = vi.fn().mockResolvedValue([[{ visit_date: '2026-10-16', visit_number: 661016001 }]]);
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  await expect(repository.visitsBetween('2026-10-01', '2026-10-31')).resolves.toEqual([{ date: '2026-10-16', visitNumber: '661016001' }]);
  expect(execute).toHaveBeenCalledWith(expect.stringContaining("DATE_FORMAT(o.vstdate, '%Y-%m-%d') AS visit_date"), ['100001', '2026-10-01', '2026-10-31']);
});

const visitRow = { visit_number: 'VN-1', hn: '450014298', patient_name: 'นางสมร ศาลารักษ์', patient_age: 70, telephone: null,
  house_number: '154', subdistrict_code: '470602', subdistrict_name: 'ต.ปลาโหล อ.วาริชภูมิ จ.สกลนคร', village_code: '2' };

test('adds the village name from hosp_moo_control to the address', async () => {
  const execute = vi.fn(async (sql: string): Promise<[unknown]> => (sql.includes('hosp_moo_control')
    ? [[{ subdistrict_code: '470602', village_code: '02', village_name: Buffer.from('จิ๋ว', 'utf8') }, { subdistrict_code: '470602', village_code: '03', village_name: 'ดอนยานาง' }]]
    : [[visitRow]]));
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  const [candidate] = await repository.eligibleFor(new Date('2026-10-19T03:00:00Z'));
  expect(candidate?.deliveryAddress).toBe('154 หมู่ 2 บ้านจิ๋ว ต.ปลาโหล อ.วาริชภูมิ จ.สกลนคร');
  await expect(repository.villageNames()).resolves.toEqual(new Map([['470602/02', 'จิ๋ว'], ['470602/03', 'ดอนยานาง']]));
  // hosp_moo_control names its village number column moo, not moopart as in patient.
  expect(execute).toHaveBeenCalledWith(expect.stringMatching(/\bmoo AS village_code\b.*FROM hosp_moo_control/), []);
});

test('without hosp_moo_control the address is shown as HOSxP has it', async () => {
  const execute = vi.fn(async (sql: string): Promise<[unknown]> => {
    if (sql.includes('hosp_moo_control')) throw new Error("Table 'hos.hosp_moo_control' doesn't exist");
    return [[visitRow]];
  });
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  const [candidate] = await repository.eligibleFor(new Date('2026-10-19T03:00:00Z'));
  expect(candidate?.deliveryAddress).toBe('154 หมู่ 2 ต.ปลาโหล อ.วาริชภูมิ จ.สกลนคร');
});

test('a failed read of hosp_moo_control is tried again on the next page load', async () => {
  let fail = true;
  const execute = vi.fn(async (sql: string): Promise<[unknown]> => {
    if (sql.includes('hosp_moo_control')) {
      if (fail) throw new Error('SELECT command denied');
      return [[{ subdistrict_code: '470602', village_code: '2', village_name: 'จิ๋ว' }]];
    }
    return [[visitRow]];
  });
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  await expect(repository.villageNames()).resolves.toEqual(new Map());
  fail = false;
  await expect(repository.villageNames()).resolves.toEqual(new Map([['470602/02', 'จิ๋ว']]));
});

test('reads the รพ.สต. of each village from hosp_moo_control, and waits a minute before trying again after a failure', async () => {
  clearVillageNameCache();
  let fail = true;
  const execute = vi.fn(async (sql: string): Promise<[unknown]> => {
    if (fail) throw new Error("Unknown column 'hosp_sname'");
    expect(sql).toMatch(/hosp_sname FROM hosp_moo_control/);
    return [[
      { subdistrict_code: '470601', village_code: '5', hosp_sname: Buffer.from('รพ.สต.ตาดโพนไผ่', 'utf8') },
      { subdistrict_code: '470602', village_code: '03', hosp_sname: 'รพ.สต.ปลาโหล' },
      { subdistrict_code: '470602', village_code: '04', hosp_sname: '' },
    ]];
  });
  const repository = new MysqlHosCandidateRepository({ execute }, ['100001']);

  await expect(repository.villageHealthCenters()).resolves.toEqual(new Map());
  fail = false;
  await expect(repository.villageHealthCenters()).resolves.toEqual(new Map());
  expect(execute).toHaveBeenCalledTimes(1);

  clearVillageNameCache();
  await expect(repository.villageHealthCenters()).resolves.toEqual(new Map([['470601/05', 'รพ.สต.ตาดโพนไผ่'], ['470602/03', 'รพ.สต.ปลาโหล']]));
});
