import type { InsuranceGroup } from '@/domain/delivery/insurance-right';

export type HosCandidate = {
  visitNumber: string;
  hn: string;
  patientName: string;
  patientAge: number | null;
  telephone: string | null;
  deliveryAddress: string;
  subdistrictCode: string;
  subdistrictName: string | null;
  villageCode: string;
  // The visit's insurance right (ovst.pttype) with its HOSxP name and scheme group; null code when HOSxP has none.
  pttype: string | null;
  pttypeName: string | null;
  insuranceGroup: InsuranceGroup;
};

// A candidate as pharmacy sees it: the active delivery zone its HOSxP address maps to, if any.
export type ZonedCandidate = HosCandidate & { zone: { id: string; displayName: string } | null };

export type HosCandidateRow = {
  visit_number: string | number;
  hn: string | number;
  patient_name: string | Buffer | null;
  patient_age: number | string | null;
  telephone: string | Buffer | null;
  house_number: string | Buffer | null;
  subdistrict_code: string | number | null;
  subdistrict_name: string | Buffer | null;
  village_code: string | number | null;
  pttype?: string | number | null;
};

// A HOSxP village with eligible visits, used to set up delivery zones.
export type HosVillage = {
  subdistrictCode: string;
  villageCode: string;
  subdistrictName: string | null;
  visits: number;
};

export type HosVillageRow = {
  subdistrict_code: string | number | null;
  village_code: string | number | null;
  subdistrict_name: string | Buffer | null;
  visits: number | string;
};

// An eligible visit and its Thai service date, used to mark busy days on the calendar.
export type HosVisitDay = { date: string; visitNumber: string };

export type HosVisitDayRow = { visit_date: string; visit_number: string | number };

// A patient as HOSxP has them now: name with title, and registered address with the village name.
export type HosPatient = { name: string; address: string };

export type HosPatientRow = {
  hn: string | number;
  patient_name: string | Buffer | null;
  house_number: string | Buffer | null;
  village_code: string | number | null;
  subdistrict_code: string | number | null;
  subdistrict_name: string | Buffer | null;
};

// A pttype as the HOSxP pttype table names it, with its NHSO scheme code (hipdata_code) when the install has one.
export type HosPttype = { name: string; schemeCode: string | null };
