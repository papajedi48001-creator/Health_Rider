-- The patient's insurance right (pttype) for the HOSxP visit, kept on the job so reports can summarise by right.
-- Jobs confirmed before this have no right yet; the app fills them from HOSxP ovst.pttype when it can.
-- AlterTable
ALTER TABLE `delivery_requests`
  ADD COLUMN `pttype` VARCHAR(20) NULL,
  ADD COLUMN `pttypeName` VARCHAR(255) NULL,
  ADD COLUMN `insuranceGroup` VARCHAR(20) NOT NULL DEFAULT 'unknown';
