-- Lot 1b de l'audit backend : crée les contraintes d'unicité, index et clés étrangères
-- déclarés dans le schéma Prisma mais jamais créés par les migrations précédentes
-- (voir prisma/migration-drift-baseline.sql). Idempotent : la production en possède déjà une partie.
-- Les données de production ont été vérifiées le 2026-12-25 : aucun doublon, aucune ligne orpheline.

-- 1. Contraintes d'unicité (prérequis des clés étrangères composites)
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAssetAssignment_organizationId_id_key" ON "EnterpriseAssetAssignment"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAssetCategory_organizationId_code_key" ON "EnterpriseAssetCategory"("organizationId", "code");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAssetCategory_organizationId_id_key" ON "EnterpriseAssetCategory"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAssetIncident_organizationId_id_key" ON "EnterpriseAssetIncident"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAssetIncident_organizationId_reference_key" ON "EnterpriseAssetIncident"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAssetMaintenance_organizationId_id_key" ON "EnterpriseAssetMaintenance"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAssetMaintenance_organizationId_reference_key" ON "EnterpriseAssetMaintenance"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAsset_organizationId_code_key" ON "EnterpriseAsset"("organizationId", "code");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAsset_organizationId_id_key" ON "EnterpriseAsset"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAsset_organizationId_serialNumber_key" ON "EnterpriseAsset"("organizationId", "serialNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseAttendance_organizationId_employeeId_attendanceDa_key" ON "EnterpriseAttendance"("organizationId", "employeeId", "attendanceDate");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseContract_organizationId_reference_key" ON "EnterpriseContract"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseEmployeeAssignment_organizationId_id_key" ON "EnterpriseEmployeeAssignment"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseEmployee_organizationId_employeeNumber_key" ON "EnterpriseEmployee"("organizationId", "employeeNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseEmployee_organizationId_organizationMemberId_key" ON "EnterpriseEmployee"("organizationId", "organizationMemberId");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseEmploymentContract_organizationId_employeeId_vers_key" ON "EnterpriseEmploymentContract"("organizationId", "employeeId", "versionNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseEmploymentContract_organizationId_reference_key" ON "EnterpriseEmploymentContract"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseFulfillmentItem_organizationId_fulfillmentId_sale_key" ON "EnterpriseFulfillmentItem"("organizationId", "fulfillmentId", "salesOrderItemId");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseFulfillment_organizationId_id_key" ON "EnterpriseFulfillment"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseFulfillment_organizationId_idempotencyKey_key" ON "EnterpriseFulfillment"("organizationId", "idempotencyKey");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseFulfillment_organizationId_reference_key" ON "EnterpriseFulfillment"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseInventoryCountLine_organizationId_inventoryCountI_key" ON "EnterpriseInventoryCountLine"("organizationId", "inventoryCountId", "inventoryItemId", "stockLotId");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseInventoryCount_organizationId_id_key" ON "EnterpriseInventoryCount"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseInventoryCount_organizationId_reference_key" ON "EnterpriseInventoryCount"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseLead_organizationId_convertedOpportunityId_key" ON "EnterpriseLead"("organizationId", "convertedOpportunityId");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseLead_organizationId_id_key" ON "EnterpriseLead"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseLead_organizationId_reference_key" ON "EnterpriseLead"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseLeaveRequest_organizationId_id_key" ON "EnterpriseLeaveRequest"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseLeaveRequest_organizationId_reference_key" ON "EnterpriseLeaveRequest"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseOpportunity_organizationId_id_key" ON "EnterpriseOpportunity"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseOpportunity_organizationId_reference_key" ON "EnterpriseOpportunity"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayrollItem_organizationId_id_key" ON "EnterprisePayrollItem"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayrollItem_organizationId_payrollRunId_employeeI_key" ON "EnterprisePayrollItem"("organizationId", "payrollRunId", "employeeId");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayrollPeriod_organizationId_code_key" ON "EnterprisePayrollPeriod"("organizationId", "code");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayrollPeriod_organizationId_id_key" ON "EnterprisePayrollPeriod"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayrollPeriod_organizationId_periodStart_periodEn_key" ON "EnterprisePayrollPeriod"("organizationId", "periodStart", "periodEnd");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayrollRun_organizationId_id_key" ON "EnterprisePayrollRun"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayrollRun_organizationId_reference_key" ON "EnterprisePayrollRun"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayslip_organizationId_id_key" ON "EnterprisePayslip"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayslip_organizationId_payrollItemId_key" ON "EnterprisePayslip"("organizationId", "payrollItemId");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterprisePayslip_organizationId_payslipNumber_key" ON "EnterprisePayslip"("organizationId", "payslipNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProjectDeliverable_organizationId_id_key" ON "EnterpriseProjectDeliverable"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProjectDeliverable_organizationId_projectId_refer_key" ON "EnterpriseProjectDeliverable"("organizationId", "projectId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProjectIssue_organizationId_id_key" ON "EnterpriseProjectIssue"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProjectIssue_organizationId_projectId_reference_key" ON "EnterpriseProjectIssue"("organizationId", "projectId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProjectMember_organizationId_projectId_employeeId_key" ON "EnterpriseProjectMember"("organizationId", "projectId", "employeeId");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProjectMilestone_organizationId_id_key" ON "EnterpriseProjectMilestone"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProjectMilestone_organizationId_projectId_referen_key" ON "EnterpriseProjectMilestone"("organizationId", "projectId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProjectRisk_organizationId_id_key" ON "EnterpriseProjectRisk"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProjectRisk_organizationId_projectId_reference_key" ON "EnterpriseProjectRisk"("organizationId", "projectId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseProject_organizationId_reference_key" ON "EnterpriseProject"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseQuoteItem_organizationId_id_key" ON "EnterpriseQuoteItem"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseQuote_organizationId_convertedOrderId_key" ON "EnterpriseQuote"("organizationId", "convertedOrderId");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseQuote_organizationId_id_key" ON "EnterpriseQuote"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseQuote_organizationId_reference_key" ON "EnterpriseQuote"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseSalesOrder_organizationId_reference_key" ON "EnterpriseSalesOrder"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseStockAdjustment_organizationId_id_key" ON "EnterpriseStockAdjustment"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseStockAdjustment_organizationId_idempotencyKey_key" ON "EnterpriseStockAdjustment"("organizationId", "idempotencyKey");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseStockAdjustment_organizationId_reference_key" ON "EnterpriseStockAdjustment"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseStockTransfer_organizationId_id_key" ON "EnterpriseStockTransfer"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseStockTransfer_organizationId_reference_key" ON "EnterpriseStockTransfer"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseTimesheetEntry_organizationId_id_key" ON "EnterpriseTimesheetEntry"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseTimesheet_organizationId_employeeId_periodStart_p_key" ON "EnterpriseTimesheet"("organizationId", "employeeId", "periodStart", "periodEnd");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseTimesheet_organizationId_id_key" ON "EnterpriseTimesheet"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseTimesheet_organizationId_reference_key" ON "EnterpriseTimesheet"("organizationId", "reference");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseWorkSchedule_organizationId_id_key" ON "EnterpriseWorkSchedule"("organizationId", "id");
CREATE UNIQUE INDEX IF NOT EXISTS "EnterpriseWorkflowRun_workflowDefinitionId_triggerEventId_s_key" ON "EnterpriseWorkflowRun"("workflowDefinitionId", "triggerEventId", "sourceEntityType", "sourceEntityId");

-- 2. Index
CREATE INDEX IF NOT EXISTS "BusinessSector_code_idx" ON "BusinessSector"("code");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetAssignment_organizationId_assetId_status_idx" ON "EnterpriseAssetAssignment"("organizationId", "assetId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetAssignment_organizationId_departmentId_statu_idx" ON "EnterpriseAssetAssignment"("organizationId", "departmentId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetAssignment_organizationId_employeeId_status_idx" ON "EnterpriseAssetAssignment"("organizationId", "employeeId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetCategory_archivedAt_idx" ON "EnterpriseAssetCategory"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetCategory_organizationId_status_name_idx" ON "EnterpriseAssetCategory"("organizationId", "status", "name");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetIncident_archivedAt_idx" ON "EnterpriseAssetIncident"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetIncident_organizationId_assetId_status_sever_idx" ON "EnterpriseAssetIncident"("organizationId", "assetId", "status", "severity");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetIncident_organizationId_responsibleUserId_st_idx" ON "EnterpriseAssetIncident"("organizationId", "responsibleUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetMaintenance_archivedAt_idx" ON "EnterpriseAssetMaintenance"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetMaintenance_organizationId_assetId_status_du_idx" ON "EnterpriseAssetMaintenance"("organizationId", "assetId", "status", "dueAt");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetMaintenance_organizationId_responsibleUserId_idx" ON "EnterpriseAssetMaintenance"("organizationId", "responsibleUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAssetMaintenance_organizationId_supplierId_status_idx" ON "EnterpriseAssetMaintenance"("organizationId", "supplierId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAsset_archivedAt_idx" ON "EnterpriseAsset"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseAsset_organizationId_categoryId_status_idx" ON "EnterpriseAsset"("organizationId", "categoryId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAsset_organizationId_purchaseId_idx" ON "EnterpriseAsset"("organizationId", "purchaseId");
CREATE INDEX IF NOT EXISTS "EnterpriseAsset_organizationId_responsibleEmployeeId_status_idx" ON "EnterpriseAsset"("organizationId", "responsibleEmployeeId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAsset_organizationId_siteId_status_idx" ON "EnterpriseAsset"("organizationId", "siteId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAsset_organizationId_storageLocationId_status_idx" ON "EnterpriseAsset"("organizationId", "storageLocationId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAsset_organizationId_supplierId_idx" ON "EnterpriseAsset"("organizationId", "supplierId");
CREATE INDEX IF NOT EXISTS "EnterpriseAttendance_organizationId_attendanceDate_status_idx" ON "EnterpriseAttendance"("organizationId", "attendanceDate", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseAttendance_organizationId_siteId_attendanceDate_idx" ON "EnterpriseAttendance"("organizationId", "siteId", "attendanceDate");
CREATE INDEX IF NOT EXISTS "EnterpriseContract_archivedAt_idx" ON "EnterpriseContract"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseContract_organizationId_businessPartyId_status_idx" ON "EnterpriseContract"("organizationId", "businessPartyId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseContract_organizationId_opportunityId_idx" ON "EnterpriseContract"("organizationId", "opportunityId");
CREATE INDEX IF NOT EXISTS "EnterpriseContract_organizationId_ownerUserId_status_idx" ON "EnterpriseContract"("organizationId", "ownerUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseContract_organizationId_status_endDate_idx" ON "EnterpriseContract"("organizationId", "status", "endDate");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployeeAssignment_organizationId_departmentId_st_idx" ON "EnterpriseEmployeeAssignment"("organizationId", "departmentId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployeeAssignment_organizationId_employeeId_stat_idx" ON "EnterpriseEmployeeAssignment"("organizationId", "employeeId", "status", "startsAt");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployeeAssignment_organizationId_siteId_status_idx" ON "EnterpriseEmployeeAssignment"("organizationId", "siteId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployee_archivedAt_idx" ON "EnterpriseEmployee"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployee_organizationId_businessPartyId_idx" ON "EnterpriseEmployee"("organizationId", "businessPartyId");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployee_organizationId_departmentId_employmentSt_idx" ON "EnterpriseEmployee"("organizationId", "departmentId", "employmentStatus");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployee_organizationId_employmentStatus_displayN_idx" ON "EnterpriseEmployee"("organizationId", "employmentStatus", "displayName");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployee_organizationId_managerEmployeeId_employm_idx" ON "EnterpriseEmployee"("organizationId", "managerEmployeeId", "employmentStatus");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployee_organizationId_positionId_employmentStat_idx" ON "EnterpriseEmployee"("organizationId", "positionId", "employmentStatus");
CREATE INDEX IF NOT EXISTS "EnterpriseEmployee_organizationId_siteId_employmentStatus_idx" ON "EnterpriseEmployee"("organizationId", "siteId", "employmentStatus");
CREATE INDEX IF NOT EXISTS "EnterpriseEmploymentContract_archivedAt_idx" ON "EnterpriseEmploymentContract"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseEmploymentContract_organizationId_employeeId_stat_idx" ON "EnterpriseEmploymentContract"("organizationId", "employeeId", "status", "startDate");
CREATE INDEX IF NOT EXISTS "EnterpriseEmploymentContract_organizationId_endDate_status_idx" ON "EnterpriseEmploymentContract"("organizationId", "endDate", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseEmploymentContract_organizationId_supersedesContr_idx" ON "EnterpriseEmploymentContract"("organizationId", "supersedesContractId");
CREATE INDEX IF NOT EXISTS "EnterpriseFulfillmentItem_organizationId_salesOrderItemId_idx" ON "EnterpriseFulfillmentItem"("organizationId", "salesOrderItemId");
CREATE INDEX IF NOT EXISTS "EnterpriseFulfillment_organizationId_fulfilledAt_idx" ON "EnterpriseFulfillment"("organizationId", "fulfilledAt");
CREATE INDEX IF NOT EXISTS "EnterpriseFulfillment_organizationId_salesOrderId_status_idx" ON "EnterpriseFulfillment"("organizationId", "salesOrderId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryBalance_organizationId_stockLotId_idx" ON "EnterpriseInventoryBalance"("organizationId", "stockLotId");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryBalance_organizationId_storageLocationId_idx" ON "EnterpriseInventoryBalance"("organizationId", "storageLocationId", "inventoryItemId");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryBalance_organizationId_warehouseId_inven_idx" ON "EnterpriseInventoryBalance"("organizationId", "warehouseId", "inventoryItemId");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryCountLine_organizationId_inventoryItemId_idx" ON "EnterpriseInventoryCountLine"("organizationId", "inventoryItemId");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryCountLine_organizationId_stockLotId_idx" ON "EnterpriseInventoryCountLine"("organizationId", "stockLotId");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryCount_archivedAt_idx" ON "EnterpriseInventoryCount"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryCount_organizationId_plannedAt_status_idx" ON "EnterpriseInventoryCount"("organizationId", "plannedAt", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryCount_organizationId_storageLocationId_s_idx" ON "EnterpriseInventoryCount"("organizationId", "storageLocationId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryCount_organizationId_warehouseId_status_idx" ON "EnterpriseInventoryCount"("organizationId", "warehouseId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryItem_archivedAt_idx" ON "EnterpriseInventoryItem"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryItem_organizationId_minimumQuantity_idx" ON "EnterpriseInventoryItem"("organizationId", "minimumQuantity");
CREATE INDEX IF NOT EXISTS "EnterpriseInventoryItem_organizationId_status_idx" ON "EnterpriseInventoryItem"("organizationId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseLead_archivedAt_idx" ON "EnterpriseLead"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseLead_organizationId_convertedPartyId_idx" ON "EnterpriseLead"("organizationId", "convertedPartyId");
CREATE INDEX IF NOT EXISTS "EnterpriseLead_organizationId_normalizedName_status_idx" ON "EnterpriseLead"("organizationId", "normalizedName", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseLead_organizationId_ownerUserId_status_idx" ON "EnterpriseLead"("organizationId", "ownerUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseLead_organizationId_status_createdAt_idx" ON "EnterpriseLead"("organizationId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "EnterpriseLeaveRequest_archivedAt_idx" ON "EnterpriseLeaveRequest"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseLeaveRequest_organizationId_approverUserId_status_idx" ON "EnterpriseLeaveRequest"("organizationId", "approverUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseLeaveRequest_organizationId_employeeId_status_sta_idx" ON "EnterpriseLeaveRequest"("organizationId", "employeeId", "status", "startDate");
CREATE INDEX IF NOT EXISTS "EnterpriseLeaveRequest_organizationId_startDate_endDate_idx" ON "EnterpriseLeaveRequest"("organizationId", "startDate", "endDate");
CREATE INDEX IF NOT EXISTS "EnterpriseOpportunity_archivedAt_idx" ON "EnterpriseOpportunity"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseOpportunity_organizationId_businessPartyId_status_idx" ON "EnterpriseOpportunity"("organizationId", "businessPartyId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseOpportunity_organizationId_departmentId_status_idx" ON "EnterpriseOpportunity"("organizationId", "departmentId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseOpportunity_organizationId_ownerUserId_status_idx" ON "EnterpriseOpportunity"("organizationId", "ownerUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseOpportunity_organizationId_status_expectedCloseDa_idx" ON "EnterpriseOpportunity"("organizationId", "status", "expectedCloseDate");
CREATE INDEX IF NOT EXISTS "EnterprisePayrollItem_organizationId_employeeId_createdAt_idx" ON "EnterprisePayrollItem"("organizationId", "employeeId", "createdAt");
CREATE INDEX IF NOT EXISTS "EnterprisePayrollItem_organizationId_employmentContractId_idx" ON "EnterprisePayrollItem"("organizationId", "employmentContractId");
CREATE INDEX IF NOT EXISTS "EnterprisePayrollPeriod_organizationId_status_periodStart_idx" ON "EnterprisePayrollPeriod"("organizationId", "status", "periodStart");
CREATE INDEX IF NOT EXISTS "EnterprisePayrollRun_archivedAt_idx" ON "EnterprisePayrollRun"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterprisePayrollRun_organizationId_approverUserId_status_idx" ON "EnterprisePayrollRun"("organizationId", "approverUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterprisePayrollRun_organizationId_payrollPeriodId_status_idx" ON "EnterprisePayrollRun"("organizationId", "payrollPeriodId", "status");
CREATE INDEX IF NOT EXISTS "EnterprisePayrollRun_organizationId_preparedByUserId_status_idx" ON "EnterprisePayrollRun"("organizationId", "preparedByUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterprisePayslip_organizationId_status_generatedAt_idx" ON "EnterprisePayslip"("organizationId", "status", "generatedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectDeliverable_organizationId_milestoneId_sta_idx" ON "EnterpriseProjectDeliverable"("organizationId", "milestoneId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectDeliverable_organizationId_ownerUserId_sta_idx" ON "EnterpriseProjectDeliverable"("organizationId", "ownerUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectDeliverable_organizationId_projectId_statu_idx" ON "EnterpriseProjectDeliverable"("organizationId", "projectId", "status", "dueDate");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectIssue_organizationId_ownerUserId_status_idx" ON "EnterpriseProjectIssue"("organizationId", "ownerUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectIssue_organizationId_projectId_status_prio_idx" ON "EnterpriseProjectIssue"("organizationId", "projectId", "status", "priority");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectMember_organizationId_employeeId_status_idx" ON "EnterpriseProjectMember"("organizationId", "employeeId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectMember_organizationId_projectId_status_idx" ON "EnterpriseProjectMember"("organizationId", "projectId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectMilestone_organizationId_ownerUserId_statu_idx" ON "EnterpriseProjectMilestone"("organizationId", "ownerUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectMilestone_organizationId_projectId_status__idx" ON "EnterpriseProjectMilestone"("organizationId", "projectId", "status", "dueDate");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectRisk_organizationId_ownerUserId_status_idx" ON "EnterpriseProjectRisk"("organizationId", "ownerUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProjectRisk_organizationId_projectId_status_sever_idx" ON "EnterpriseProjectRisk"("organizationId", "projectId", "status", "severity");
CREATE INDEX IF NOT EXISTS "EnterpriseProject_archivedAt_idx" ON "EnterpriseProject"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseProject_organizationId_businessPartyId_status_idx" ON "EnterpriseProject"("organizationId", "businessPartyId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProject_organizationId_contractId_idx" ON "EnterpriseProject"("organizationId", "contractId");
CREATE INDEX IF NOT EXISTS "EnterpriseProject_organizationId_departmentId_status_idx" ON "EnterpriseProject"("organizationId", "departmentId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProject_organizationId_ownerUserId_status_idx" ON "EnterpriseProject"("organizationId", "ownerUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseProject_organizationId_status_targetEndDate_idx" ON "EnterpriseProject"("organizationId", "status", "targetEndDate");
CREATE INDEX IF NOT EXISTS "EnterpriseQuoteItem_organizationId_catalogItemId_idx" ON "EnterpriseQuoteItem"("organizationId", "catalogItemId");
CREATE INDEX IF NOT EXISTS "EnterpriseQuoteItem_organizationId_quoteId_sortOrder_idx" ON "EnterpriseQuoteItem"("organizationId", "quoteId", "sortOrder");
CREATE INDEX IF NOT EXISTS "EnterpriseQuote_archivedAt_idx" ON "EnterpriseQuote"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseQuote_organizationId_businessPartyId_status_idx" ON "EnterpriseQuote"("organizationId", "businessPartyId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseQuote_organizationId_opportunityId_status_idx" ON "EnterpriseQuote"("organizationId", "opportunityId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseQuote_organizationId_status_createdAt_idx" ON "EnterpriseQuote"("organizationId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "EnterpriseQuote_organizationId_validUntil_status_idx" ON "EnterpriseQuote"("organizationId", "validUntil", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseSalesOrderItem_organizationId_catalogItemId_idx" ON "EnterpriseSalesOrderItem"("organizationId", "catalogItemId");
CREATE INDEX IF NOT EXISTS "EnterpriseSalesOrderItem_organizationId_salesOrderId_sortOr_idx" ON "EnterpriseSalesOrderItem"("organizationId", "salesOrderId", "sortOrder");
CREATE INDEX IF NOT EXISTS "EnterpriseSalesOrder_archivedAt_idx" ON "EnterpriseSalesOrder"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseSalesOrder_organizationId_businessPartyId_status_idx" ON "EnterpriseSalesOrder"("organizationId", "businessPartyId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseSalesOrder_organizationId_contractId_idx" ON "EnterpriseSalesOrder"("organizationId", "contractId");
CREATE INDEX IF NOT EXISTS "EnterpriseSalesOrder_organizationId_expectedFulfillmentAt_s_idx" ON "EnterpriseSalesOrder"("organizationId", "expectedFulfillmentAt", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseSalesOrder_organizationId_opportunityId_idx" ON "EnterpriseSalesOrder"("organizationId", "opportunityId");
CREATE INDEX IF NOT EXISTS "EnterpriseSalesOrder_organizationId_status_createdAt_idx" ON "EnterpriseSalesOrder"("organizationId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "EnterpriseSectorInventoryEvent_organizationId_catalogItemId_idx" ON "EnterpriseSectorInventoryEvent"("organizationId", "catalogItemId");
CREATE INDEX IF NOT EXISTS "EnterpriseSectorInventoryEvent_organizationId_journalEntryI_idx" ON "EnterpriseSectorInventoryEvent"("organizationId", "journalEntryId");
CREATE INDEX IF NOT EXISTS "EnterpriseSectorSyncState_organizationId_targetEntityType_t_idx" ON "EnterpriseSectorSyncState"("organizationId", "targetEntityType", "targetEntityId");
CREATE INDEX IF NOT EXISTS "EnterpriseStockAdjustment_organizationId_inventoryItemId_st_idx" ON "EnterpriseStockAdjustment"("organizationId", "inventoryItemId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseStockAdjustment_organizationId_requestedByUserId__idx" ON "EnterpriseStockAdjustment"("organizationId", "requestedByUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseStockAdjustment_organizationId_warehouseId_status_idx" ON "EnterpriseStockAdjustment"("organizationId", "warehouseId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseStockLot_archivedAt_idx" ON "EnterpriseStockLot"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseStockLot_organizationId_expiryDate_status_idx" ON "EnterpriseStockLot"("organizationId", "expiryDate", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseStockLot_organizationId_storageLocationId_status_idx" ON "EnterpriseStockLot"("organizationId", "storageLocationId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseStockLot_organizationId_supplierId_idx" ON "EnterpriseStockLot"("organizationId", "supplierId");
CREATE INDEX IF NOT EXISTS "EnterpriseStockLot_organizationId_warehouseId_status_idx" ON "EnterpriseStockLot"("organizationId", "warehouseId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseStockMovement_organizationId_inventoryItemId_occu_idx" ON "EnterpriseStockMovement"("organizationId", "inventoryItemId", "occurredAt");
CREATE INDEX IF NOT EXISTS "EnterpriseStockMovement_organizationId_movementType_occurre_idx" ON "EnterpriseStockMovement"("organizationId", "movementType", "occurredAt");
CREATE INDEX IF NOT EXISTS "EnterpriseStockMovement_organizationId_sourceEntityType_sou_idx" ON "EnterpriseStockMovement"("organizationId", "sourceEntityType", "sourceEntityId");
CREATE INDEX IF NOT EXISTS "EnterpriseStockMovement_organizationId_stockLotId_occurredA_idx" ON "EnterpriseStockMovement"("organizationId", "stockLotId", "occurredAt");
CREATE INDEX IF NOT EXISTS "EnterpriseStockMovement_organizationId_storageLocationId_oc_idx" ON "EnterpriseStockMovement"("organizationId", "storageLocationId", "occurredAt");
CREATE INDEX IF NOT EXISTS "EnterpriseStockMovement_organizationId_warehouseId_occurred_idx" ON "EnterpriseStockMovement"("organizationId", "warehouseId", "occurredAt");
CREATE INDEX IF NOT EXISTS "EnterpriseStockTransferLine_organizationId_inventoryItemId_idx" ON "EnterpriseStockTransferLine"("organizationId", "inventoryItemId");
CREATE INDEX IF NOT EXISTS "EnterpriseStockTransferLine_organizationId_stockLotId_idx" ON "EnterpriseStockTransferLine"("organizationId", "stockLotId");
CREATE INDEX IF NOT EXISTS "EnterpriseStockTransferLine_organizationId_stockTransferId_idx" ON "EnterpriseStockTransferLine"("organizationId", "stockTransferId");
CREATE INDEX IF NOT EXISTS "EnterpriseStockTransfer_archivedAt_idx" ON "EnterpriseStockTransfer"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseStockTransfer_organizationId_destinationWarehouse_idx" ON "EnterpriseStockTransfer"("organizationId", "destinationWarehouseId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseStockTransfer_organizationId_requestedAt_status_idx" ON "EnterpriseStockTransfer"("organizationId", "requestedAt", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseStockTransfer_organizationId_sourceWarehouseId_st_idx" ON "EnterpriseStockTransfer"("organizationId", "sourceWarehouseId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseTimesheetEntry_organizationId_businessPartyId_wor_idx" ON "EnterpriseTimesheetEntry"("organizationId", "businessPartyId", "workDate");
CREATE INDEX IF NOT EXISTS "EnterpriseTimesheetEntry_organizationId_contractId_workDate_idx" ON "EnterpriseTimesheetEntry"("organizationId", "contractId", "workDate");
CREATE INDEX IF NOT EXISTS "EnterpriseTimesheetEntry_organizationId_projectId_workDate_idx" ON "EnterpriseTimesheetEntry"("organizationId", "projectId", "workDate");
CREATE INDEX IF NOT EXISTS "EnterpriseTimesheetEntry_organizationId_taskId_workDate_idx" ON "EnterpriseTimesheetEntry"("organizationId", "taskId", "workDate");
CREATE INDEX IF NOT EXISTS "EnterpriseTimesheetEntry_organizationId_timesheetId_workDat_idx" ON "EnterpriseTimesheetEntry"("organizationId", "timesheetId", "workDate");
CREATE INDEX IF NOT EXISTS "EnterpriseTimesheet_archivedAt_idx" ON "EnterpriseTimesheet"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseTimesheet_organizationId_approverUserId_status_idx" ON "EnterpriseTimesheet"("organizationId", "approverUserId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseTimesheet_organizationId_employeeId_status_idx" ON "EnterpriseTimesheet"("organizationId", "employeeId", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseTimesheet_organizationId_periodStart_periodEnd_idx" ON "EnterpriseTimesheet"("organizationId", "periodStart", "periodEnd");
CREATE INDEX IF NOT EXISTS "EnterpriseWorkSchedule_archivedAt_idx" ON "EnterpriseWorkSchedule"("archivedAt");
CREATE INDEX IF NOT EXISTS "EnterpriseWorkSchedule_organizationId_dayOfWeek_status_idx" ON "EnterpriseWorkSchedule"("organizationId", "dayOfWeek", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseWorkSchedule_organizationId_employeeId_status_eff_idx" ON "EnterpriseWorkSchedule"("organizationId", "employeeId", "status", "effectiveFrom");
CREATE INDEX IF NOT EXISTS "EnterpriseWorkSchedule_organizationId_scheduleDate_status_idx" ON "EnterpriseWorkSchedule"("organizationId", "scheduleDate", "status");
CREATE INDEX IF NOT EXISTS "EnterpriseWorkflowStepRun_workflowRunId_workflowStepId_idx" ON "EnterpriseWorkflowStepRun"("workflowRunId", "workflowStepId");
CREATE INDEX IF NOT EXISTS "HealthBillingExtension_organizationId_patientFinancialProfi_idx" ON "HealthBillingExtension"("organizationId", "patientFinancialProfileId");
CREATE INDEX IF NOT EXISTS "HealthBillingExtension_organizationId_syncStatus_idx" ON "HealthBillingExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "HealthBillingServiceCatalog_organizationId_isActive_categor_idx" ON "HealthBillingServiceCatalog"("organizationId", "isActive", "category", "sortOrder");
CREATE INDEX IF NOT EXISTS "HealthInsuranceReceivableExtension_organizationId_syncStatu_idx" ON "HealthInsuranceReceivableExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "HealthInvoicePayerComponent_organizationId_receivableId_idx" ON "HealthInvoicePayerComponent"("organizationId", "receivableId");
CREATE INDEX IF NOT EXISTS "HealthInvoicePayerComponent_organizationId_salesInvoiceId_idx" ON "HealthInvoicePayerComponent"("organizationId", "salesInvoiceId");
CREATE INDEX IF NOT EXISTS "HealthMedicalInvoicePayment_organizationId_paymentDate_stat_idx" ON "HealthMedicalInvoicePayment"("organizationId", "paymentDate", "status");
CREATE INDEX IF NOT EXISTS "HealthMedicalInvoice_organizationId_consultationId_idx" ON "HealthMedicalInvoice"("organizationId", "consultationId");
CREATE INDEX IF NOT EXISTS "HealthMedicalInvoice_organizationId_dueDate_idx" ON "HealthMedicalInvoice"("organizationId", "dueDate");
CREATE INDEX IF NOT EXISTS "HealthPatientFinancialProfile_organizationId_syncStatus_idx" ON "HealthPatientFinancialProfile"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "HealthPayerAllocation_organizationId_payerComponentId_statu_idx" ON "HealthPayerAllocation"("organizationId", "payerComponentId", "status");
CREATE INDEX IF NOT EXISTS "HealthPayerAllocation_organizationId_paymentAllocationId_idx" ON "HealthPayerAllocation"("organizationId", "paymentAllocationId");
CREATE INDEX IF NOT EXISTS "HealthPaymentExtension_organizationId_payerBusinessPartyId_idx" ON "HealthPaymentExtension"("organizationId", "payerBusinessPartyId");
CREATE INDEX IF NOT EXISTS "HealthPaymentExtension_organizationId_syncStatus_idx" ON "HealthPaymentExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "HealthServiceCatalogExtension_organizationId_syncStatus_idx" ON "HealthServiceCatalogExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "PharmacyCashExtension_organizationId_syncStatus_idx" ON "PharmacyCashExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "PharmacyInvoiceExtension_organizationId_syncStatus_idx" ON "PharmacyInvoiceExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "PharmacyPaymentExtension_organizationId_syncStatus_idx" ON "PharmacyPaymentExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "PharmacyProductExtension_organizationId_syncStatus_idx" ON "PharmacyProductExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "PharmacyPurchaseExtension_organizationId_syncStatus_idx" ON "PharmacyPurchaseExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "PharmacySalesExtension_organizationId_businessPartyId_idx" ON "PharmacySalesExtension"("organizationId", "businessPartyId");
CREATE INDEX IF NOT EXISTS "PharmacySalesExtension_organizationId_syncStatus_idx" ON "PharmacySalesExtension"("organizationId", "syncStatus");
CREATE INDEX IF NOT EXISTS "PharmacySupplierExtension_organizationId_syncStatus_idx" ON "PharmacySupplierExtension"("organizationId", "syncStatus");

-- 3. Clés étrangères
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AssistantArtifactDraft_enterpriseMessageId_fkey' AND conrelid = '"AssistantArtifactDraft"'::regclass) THEN
    ALTER TABLE "AssistantArtifactDraft" ADD CONSTRAINT "AssistantArtifactDraft_enterpriseMessageId_fkey" FOREIGN KEY ("enterpriseMessageId") REFERENCES "EnterpriseAiMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AssistantArtifactDraft_personalMessageId_fkey' AND conrelid = '"AssistantArtifactDraft"'::regclass) THEN
    ALTER TABLE "AssistantArtifactDraft" ADD CONSTRAINT "AssistantArtifactDraft_personalMessageId_fkey" FOREIGN KEY ("personalMessageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AssistantPrivateResearchCheckpoint_enterpriseMessageId_fkey' AND conrelid = '"AssistantPrivateResearchCheckpoint"'::regclass) THEN
    ALTER TABLE "AssistantPrivateResearchCheckpoint" ADD CONSTRAINT "AssistantPrivateResearchCheckpoint_enterpriseMessageId_fkey" FOREIGN KEY ("enterpriseMessageId") REFERENCES "EnterpriseAiMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseAsset_organizationId_categoryId_fkey' AND conrelid = '"EnterpriseAsset"'::regclass) THEN
    ALTER TABLE "EnterpriseAsset" ADD CONSTRAINT "EnterpriseAsset_organizationId_categoryId_fkey" FOREIGN KEY ("organizationId", "categoryId") REFERENCES "EnterpriseAssetCategory"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseAsset_organizationId_siteId_fkey' AND conrelid = '"EnterpriseAsset"'::regclass) THEN
    ALTER TABLE "EnterpriseAsset" ADD CONSTRAINT "EnterpriseAsset_organizationId_siteId_fkey" FOREIGN KEY ("organizationId", "siteId") REFERENCES "EnterpriseSite"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseAsset_organizationId_storageLocationId_fkey' AND conrelid = '"EnterpriseAsset"'::regclass) THEN
    ALTER TABLE "EnterpriseAsset" ADD CONSTRAINT "EnterpriseAsset_organizationId_storageLocationId_fkey" FOREIGN KEY ("organizationId", "storageLocationId") REFERENCES "EnterpriseStorageLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseAssetAssignment_organizationId_assetId_fkey' AND conrelid = '"EnterpriseAssetAssignment"'::regclass) THEN
    ALTER TABLE "EnterpriseAssetAssignment" ADD CONSTRAINT "EnterpriseAssetAssignment_organizationId_assetId_fkey" FOREIGN KEY ("organizationId", "assetId") REFERENCES "EnterpriseAsset"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseAssetAssignment_organizationId_employeeId_fkey' AND conrelid = '"EnterpriseAssetAssignment"'::regclass) THEN
    ALTER TABLE "EnterpriseAssetAssignment" ADD CONSTRAINT "EnterpriseAssetAssignment_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseAssetIncident_organizationId_assetId_fkey' AND conrelid = '"EnterpriseAssetIncident"'::regclass) THEN
    ALTER TABLE "EnterpriseAssetIncident" ADD CONSTRAINT "EnterpriseAssetIncident_organizationId_assetId_fkey" FOREIGN KEY ("organizationId", "assetId") REFERENCES "EnterpriseAsset"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseAssetMaintenance_organizationId_assetId_fkey' AND conrelid = '"EnterpriseAssetMaintenance"'::regclass) THEN
    ALTER TABLE "EnterpriseAssetMaintenance" ADD CONSTRAINT "EnterpriseAssetMaintenance_organizationId_assetId_fkey" FOREIGN KEY ("organizationId", "assetId") REFERENCES "EnterpriseAsset"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseAttendance_organizationId_employeeId_fkey' AND conrelid = '"EnterpriseAttendance"'::regclass) THEN
    ALTER TABLE "EnterpriseAttendance" ADD CONSTRAINT "EnterpriseAttendance_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseBusinessPartyAddress_organizationId_businessPart_fkey' AND conrelid = '"EnterpriseBusinessPartyAddress"'::regclass) THEN
    ALTER TABLE "EnterpriseBusinessPartyAddress" ADD CONSTRAINT "EnterpriseBusinessPartyAddress_organizationId_businessPart_fkey" FOREIGN KEY ("organizationId", "businessPartyId") REFERENCES "EnterpriseBusinessParty"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseBusinessPartyContact_organizationId_businessPart_fkey' AND conrelid = '"EnterpriseBusinessPartyContact"'::regclass) THEN
    ALTER TABLE "EnterpriseBusinessPartyContact" ADD CONSTRAINT "EnterpriseBusinessPartyContact_organizationId_businessPart_fkey" FOREIGN KEY ("organizationId", "businessPartyId") REFERENCES "EnterpriseBusinessParty"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseBusinessPartyRole_organizationId_businessPartyId_fkey' AND conrelid = '"EnterpriseBusinessPartyRole"'::regclass) THEN
    ALTER TABLE "EnterpriseBusinessPartyRole" ADD CONSTRAINT "EnterpriseBusinessPartyRole_organizationId_businessPartyId_fkey" FOREIGN KEY ("organizationId", "businessPartyId") REFERENCES "EnterpriseBusinessParty"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseCatalogCategory_organizationId_parentCategoryId_fkey' AND conrelid = '"EnterpriseCatalogCategory"'::regclass) THEN
    ALTER TABLE "EnterpriseCatalogCategory" ADD CONSTRAINT "EnterpriseCatalogCategory_organizationId_parentCategoryId_fkey" FOREIGN KEY ("organizationId", "parentCategoryId") REFERENCES "EnterpriseCatalogCategory"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseCatalogItem_organizationId_categoryId_fkey' AND conrelid = '"EnterpriseCatalogItem"'::regclass) THEN
    ALTER TABLE "EnterpriseCatalogItem" ADD CONSTRAINT "EnterpriseCatalogItem_organizationId_categoryId_fkey" FOREIGN KEY ("organizationId", "categoryId") REFERENCES "EnterpriseCatalogCategory"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseCatalogItem_organizationId_unitOfMeasureId_fkey' AND conrelid = '"EnterpriseCatalogItem"'::regclass) THEN
    ALTER TABLE "EnterpriseCatalogItem" ADD CONSTRAINT "EnterpriseCatalogItem_organizationId_unitOfMeasureId_fkey" FOREIGN KEY ("organizationId", "unitOfMeasureId") REFERENCES "EnterpriseUnitOfMeasure"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseContract_organizationId_opportunityId_fkey' AND conrelid = '"EnterpriseContract"'::regclass) THEN
    ALTER TABLE "EnterpriseContract" ADD CONSTRAINT "EnterpriseContract_organizationId_opportunityId_fkey" FOREIGN KEY ("organizationId", "opportunityId") REFERENCES "EnterpriseOpportunity"("organizationId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseEmployee_organizationId_managerEmployeeId_fkey' AND conrelid = '"EnterpriseEmployee"'::regclass) THEN
    ALTER TABLE "EnterpriseEmployee" ADD CONSTRAINT "EnterpriseEmployee_organizationId_managerEmployeeId_fkey" FOREIGN KEY ("organizationId", "managerEmployeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseEmployee_organizationId_siteId_fkey' AND conrelid = '"EnterpriseEmployee"'::regclass) THEN
    ALTER TABLE "EnterpriseEmployee" ADD CONSTRAINT "EnterpriseEmployee_organizationId_siteId_fkey" FOREIGN KEY ("organizationId", "siteId") REFERENCES "EnterpriseSite"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseEmployeeAssignment_organizationId_employeeId_fkey' AND conrelid = '"EnterpriseEmployeeAssignment"'::regclass) THEN
    ALTER TABLE "EnterpriseEmployeeAssignment" ADD CONSTRAINT "EnterpriseEmployeeAssignment_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseEmploymentContract_organizationId_employeeId_fkey' AND conrelid = '"EnterpriseEmploymentContract"'::regclass) THEN
    ALTER TABLE "EnterpriseEmploymentContract" ADD CONSTRAINT "EnterpriseEmploymentContract_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseEmploymentContract_organizationId_supersedesCont_fkey' AND conrelid = '"EnterpriseEmploymentContract"'::regclass) THEN
    ALTER TABLE "EnterpriseEmploymentContract" ADD CONSTRAINT "EnterpriseEmploymentContract_organizationId_supersedesCont_fkey" FOREIGN KEY ("organizationId", "supersedesContractId") REFERENCES "EnterpriseEmploymentContract"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseFulfillment_organizationId_salesOrderId_fkey' AND conrelid = '"EnterpriseFulfillment"'::regclass) THEN
    ALTER TABLE "EnterpriseFulfillment" ADD CONSTRAINT "EnterpriseFulfillment_organizationId_salesOrderId_fkey" FOREIGN KEY ("organizationId", "salesOrderId") REFERENCES "EnterpriseSalesOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseFulfillmentItem_organizationId_fulfillmentId_fkey' AND conrelid = '"EnterpriseFulfillmentItem"'::regclass) THEN
    ALTER TABLE "EnterpriseFulfillmentItem" ADD CONSTRAINT "EnterpriseFulfillmentItem_organizationId_fulfillmentId_fkey" FOREIGN KEY ("organizationId", "fulfillmentId") REFERENCES "EnterpriseFulfillment"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseFulfillmentItem_organizationId_salesOrderItemId_fkey' AND conrelid = '"EnterpriseFulfillmentItem"'::regclass) THEN
    ALTER TABLE "EnterpriseFulfillmentItem" ADD CONSTRAINT "EnterpriseFulfillmentItem_organizationId_salesOrderItemId_fkey" FOREIGN KEY ("organizationId", "salesOrderItemId") REFERENCES "EnterpriseSalesOrderItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseInventoryBalance_organizationId_inventoryItemId_fkey' AND conrelid = '"EnterpriseInventoryBalance"'::regclass) THEN
    ALTER TABLE "EnterpriseInventoryBalance" ADD CONSTRAINT "EnterpriseInventoryBalance_organizationId_inventoryItemId_fkey" FOREIGN KEY ("organizationId", "inventoryItemId") REFERENCES "EnterpriseInventoryItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseInventoryBalance_organizationId_stockLotId_fkey' AND conrelid = '"EnterpriseInventoryBalance"'::regclass) THEN
    ALTER TABLE "EnterpriseInventoryBalance" ADD CONSTRAINT "EnterpriseInventoryBalance_organizationId_stockLotId_fkey" FOREIGN KEY ("organizationId", "stockLotId") REFERENCES "EnterpriseStockLot"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseInventoryBalance_organizationId_storageLocationI_fkey' AND conrelid = '"EnterpriseInventoryBalance"'::regclass) THEN
    ALTER TABLE "EnterpriseInventoryBalance" ADD CONSTRAINT "EnterpriseInventoryBalance_organizationId_storageLocationI_fkey" FOREIGN KEY ("organizationId", "storageLocationId") REFERENCES "EnterpriseStorageLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseInventoryBalance_organizationId_warehouseId_fkey' AND conrelid = '"EnterpriseInventoryBalance"'::regclass) THEN
    ALTER TABLE "EnterpriseInventoryBalance" ADD CONSTRAINT "EnterpriseInventoryBalance_organizationId_warehouseId_fkey" FOREIGN KEY ("organizationId", "warehouseId") REFERENCES "EnterpriseWarehouse"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseInventoryCountLine_organizationId_inventoryCount_fkey' AND conrelid = '"EnterpriseInventoryCountLine"'::regclass) THEN
    ALTER TABLE "EnterpriseInventoryCountLine" ADD CONSTRAINT "EnterpriseInventoryCountLine_organizationId_inventoryCount_fkey" FOREIGN KEY ("organizationId", "inventoryCountId") REFERENCES "EnterpriseInventoryCount"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseInventoryCountLine_organizationId_inventoryItemI_fkey' AND conrelid = '"EnterpriseInventoryCountLine"'::regclass) THEN
    ALTER TABLE "EnterpriseInventoryCountLine" ADD CONSTRAINT "EnterpriseInventoryCountLine_organizationId_inventoryItemI_fkey" FOREIGN KEY ("organizationId", "inventoryItemId") REFERENCES "EnterpriseInventoryItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseLead_organizationId_convertedOpportunityId_fkey' AND conrelid = '"EnterpriseLead"'::regclass) THEN
    ALTER TABLE "EnterpriseLead" ADD CONSTRAINT "EnterpriseLead_organizationId_convertedOpportunityId_fkey" FOREIGN KEY ("organizationId", "convertedOpportunityId") REFERENCES "EnterpriseOpportunity"("organizationId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseLeaveRequest_organizationId_employeeId_fkey' AND conrelid = '"EnterpriseLeaveRequest"'::regclass) THEN
    ALTER TABLE "EnterpriseLeaveRequest" ADD CONSTRAINT "EnterpriseLeaveRequest_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseMeetingLobbyEntry_meeting_fkey' AND conrelid = '"EnterpriseMeetingLobbyEntry"'::regclass) THEN
    ALTER TABLE "EnterpriseMeetingLobbyEntry" ADD CONSTRAINT "EnterpriseMeetingLobbyEntry_meeting_fkey" FOREIGN KEY ("meetingId") REFERENCES "EnterpriseMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseMeetingPrivateNote_meeting_fkey' AND conrelid = '"EnterpriseMeetingPrivateNote"'::regclass) THEN
    ALTER TABLE "EnterpriseMeetingPrivateNote" ADD CONSTRAINT "EnterpriseMeetingPrivateNote_meeting_fkey" FOREIGN KEY ("meetingId") REFERENCES "EnterpriseMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterprisePayrollItem_organizationId_employeeId_fkey' AND conrelid = '"EnterprisePayrollItem"'::regclass) THEN
    ALTER TABLE "EnterprisePayrollItem" ADD CONSTRAINT "EnterprisePayrollItem_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterprisePayrollItem_organizationId_employmentContractId_fkey' AND conrelid = '"EnterprisePayrollItem"'::regclass) THEN
    ALTER TABLE "EnterprisePayrollItem" ADD CONSTRAINT "EnterprisePayrollItem_organizationId_employmentContractId_fkey" FOREIGN KEY ("organizationId", "employmentContractId") REFERENCES "EnterpriseEmploymentContract"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterprisePayrollItem_organizationId_payrollRunId_fkey' AND conrelid = '"EnterprisePayrollItem"'::regclass) THEN
    ALTER TABLE "EnterprisePayrollItem" ADD CONSTRAINT "EnterprisePayrollItem_organizationId_payrollRunId_fkey" FOREIGN KEY ("organizationId", "payrollRunId") REFERENCES "EnterprisePayrollRun"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterprisePayrollRun_organizationId_payrollPeriodId_fkey' AND conrelid = '"EnterprisePayrollRun"'::regclass) THEN
    ALTER TABLE "EnterprisePayrollRun" ADD CONSTRAINT "EnterprisePayrollRun_organizationId_payrollPeriodId_fkey" FOREIGN KEY ("organizationId", "payrollPeriodId") REFERENCES "EnterprisePayrollPeriod"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterprisePayslip_organizationId_payrollItemId_fkey' AND conrelid = '"EnterprisePayslip"'::regclass) THEN
    ALTER TABLE "EnterprisePayslip" ADD CONSTRAINT "EnterprisePayslip_organizationId_payrollItemId_fkey" FOREIGN KEY ("organizationId", "payrollItemId") REFERENCES "EnterprisePayrollItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseProject_organizationId_contractId_fkey' AND conrelid = '"EnterpriseProject"'::regclass) THEN
    ALTER TABLE "EnterpriseProject" ADD CONSTRAINT "EnterpriseProject_organizationId_contractId_fkey" FOREIGN KEY ("organizationId", "contractId") REFERENCES "EnterpriseContract"("organizationId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseProjectDeliverable_organizationId_milestoneId_fkey' AND conrelid = '"EnterpriseProjectDeliverable"'::regclass) THEN
    ALTER TABLE "EnterpriseProjectDeliverable" ADD CONSTRAINT "EnterpriseProjectDeliverable_organizationId_milestoneId_fkey" FOREIGN KEY ("organizationId", "milestoneId") REFERENCES "EnterpriseProjectMilestone"("organizationId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseProjectDeliverable_organizationId_projectId_fkey' AND conrelid = '"EnterpriseProjectDeliverable"'::regclass) THEN
    ALTER TABLE "EnterpriseProjectDeliverable" ADD CONSTRAINT "EnterpriseProjectDeliverable_organizationId_projectId_fkey" FOREIGN KEY ("organizationId", "projectId") REFERENCES "EnterpriseProject"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseProjectIssue_organizationId_projectId_fkey' AND conrelid = '"EnterpriseProjectIssue"'::regclass) THEN
    ALTER TABLE "EnterpriseProjectIssue" ADD CONSTRAINT "EnterpriseProjectIssue_organizationId_projectId_fkey" FOREIGN KEY ("organizationId", "projectId") REFERENCES "EnterpriseProject"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseProjectMember_organizationId_employeeId_fkey' AND conrelid = '"EnterpriseProjectMember"'::regclass) THEN
    ALTER TABLE "EnterpriseProjectMember" ADD CONSTRAINT "EnterpriseProjectMember_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseProjectMember_organizationId_projectId_fkey' AND conrelid = '"EnterpriseProjectMember"'::regclass) THEN
    ALTER TABLE "EnterpriseProjectMember" ADD CONSTRAINT "EnterpriseProjectMember_organizationId_projectId_fkey" FOREIGN KEY ("organizationId", "projectId") REFERENCES "EnterpriseProject"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseProjectMilestone_organizationId_projectId_fkey' AND conrelid = '"EnterpriseProjectMilestone"'::regclass) THEN
    ALTER TABLE "EnterpriseProjectMilestone" ADD CONSTRAINT "EnterpriseProjectMilestone_organizationId_projectId_fkey" FOREIGN KEY ("organizationId", "projectId") REFERENCES "EnterpriseProject"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseProjectRisk_organizationId_projectId_fkey' AND conrelid = '"EnterpriseProjectRisk"'::regclass) THEN
    ALTER TABLE "EnterpriseProjectRisk" ADD CONSTRAINT "EnterpriseProjectRisk_organizationId_projectId_fkey" FOREIGN KEY ("organizationId", "projectId") REFERENCES "EnterpriseProject"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseQuote_organizationId_convertedOrderId_fkey' AND conrelid = '"EnterpriseQuote"'::regclass) THEN
    ALTER TABLE "EnterpriseQuote" ADD CONSTRAINT "EnterpriseQuote_organizationId_convertedOrderId_fkey" FOREIGN KEY ("organizationId", "convertedOrderId") REFERENCES "EnterpriseSalesOrder"("organizationId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseQuote_organizationId_opportunityId_fkey' AND conrelid = '"EnterpriseQuote"'::regclass) THEN
    ALTER TABLE "EnterpriseQuote" ADD CONSTRAINT "EnterpriseQuote_organizationId_opportunityId_fkey" FOREIGN KEY ("organizationId", "opportunityId") REFERENCES "EnterpriseOpportunity"("organizationId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseQuoteItem_organizationId_catalogItemId_fkey' AND conrelid = '"EnterpriseQuoteItem"'::regclass) THEN
    ALTER TABLE "EnterpriseQuoteItem" ADD CONSTRAINT "EnterpriseQuoteItem_organizationId_catalogItemId_fkey" FOREIGN KEY ("organizationId", "catalogItemId") REFERENCES "EnterpriseCatalogItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseQuoteItem_organizationId_quoteId_fkey' AND conrelid = '"EnterpriseQuoteItem"'::regclass) THEN
    ALTER TABLE "EnterpriseQuoteItem" ADD CONSTRAINT "EnterpriseQuoteItem_organizationId_quoteId_fkey" FOREIGN KEY ("organizationId", "quoteId") REFERENCES "EnterpriseQuote"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseSalesOrder_organizationId_contractId_fkey' AND conrelid = '"EnterpriseSalesOrder"'::regclass) THEN
    ALTER TABLE "EnterpriseSalesOrder" ADD CONSTRAINT "EnterpriseSalesOrder_organizationId_contractId_fkey" FOREIGN KEY ("organizationId", "contractId") REFERENCES "EnterpriseContract"("organizationId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseSalesOrder_organizationId_opportunityId_fkey' AND conrelid = '"EnterpriseSalesOrder"'::regclass) THEN
    ALTER TABLE "EnterpriseSalesOrder" ADD CONSTRAINT "EnterpriseSalesOrder_organizationId_opportunityId_fkey" FOREIGN KEY ("organizationId", "opportunityId") REFERENCES "EnterpriseOpportunity"("organizationId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseSalesOrderItem_organizationId_catalogItemId_fkey' AND conrelid = '"EnterpriseSalesOrderItem"'::regclass) THEN
    ALTER TABLE "EnterpriseSalesOrderItem" ADD CONSTRAINT "EnterpriseSalesOrderItem_organizationId_catalogItemId_fkey" FOREIGN KEY ("organizationId", "catalogItemId") REFERENCES "EnterpriseCatalogItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseSalesOrderItem_organizationId_salesOrderId_fkey' AND conrelid = '"EnterpriseSalesOrderItem"'::regclass) THEN
    ALTER TABLE "EnterpriseSalesOrderItem" ADD CONSTRAINT "EnterpriseSalesOrderItem_organizationId_salesOrderId_fkey" FOREIGN KEY ("organizationId", "salesOrderId") REFERENCES "EnterpriseSalesOrder"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockAdjustment_organizationId_inventoryItemId_fkey' AND conrelid = '"EnterpriseStockAdjustment"'::regclass) THEN
    ALTER TABLE "EnterpriseStockAdjustment" ADD CONSTRAINT "EnterpriseStockAdjustment_organizationId_inventoryItemId_fkey" FOREIGN KEY ("organizationId", "inventoryItemId") REFERENCES "EnterpriseInventoryItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockLot_organizationId_inventoryItemId_fkey' AND conrelid = '"EnterpriseStockLot"'::regclass) THEN
    ALTER TABLE "EnterpriseStockLot" ADD CONSTRAINT "EnterpriseStockLot_organizationId_inventoryItemId_fkey" FOREIGN KEY ("organizationId", "inventoryItemId") REFERENCES "EnterpriseInventoryItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockLot_organizationId_storageLocationId_fkey' AND conrelid = '"EnterpriseStockLot"'::regclass) THEN
    ALTER TABLE "EnterpriseStockLot" ADD CONSTRAINT "EnterpriseStockLot_organizationId_storageLocationId_fkey" FOREIGN KEY ("organizationId", "storageLocationId") REFERENCES "EnterpriseStorageLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockMovement_organizationId_inventoryItemId_fkey' AND conrelid = '"EnterpriseStockMovement"'::regclass) THEN
    ALTER TABLE "EnterpriseStockMovement" ADD CONSTRAINT "EnterpriseStockMovement_organizationId_inventoryItemId_fkey" FOREIGN KEY ("organizationId", "inventoryItemId") REFERENCES "EnterpriseInventoryItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockMovement_organizationId_stockLotId_fkey' AND conrelid = '"EnterpriseStockMovement"'::regclass) THEN
    ALTER TABLE "EnterpriseStockMovement" ADD CONSTRAINT "EnterpriseStockMovement_organizationId_stockLotId_fkey" FOREIGN KEY ("organizationId", "stockLotId") REFERENCES "EnterpriseStockLot"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockMovement_organizationId_storageLocationId_fkey' AND conrelid = '"EnterpriseStockMovement"'::regclass) THEN
    ALTER TABLE "EnterpriseStockMovement" ADD CONSTRAINT "EnterpriseStockMovement_organizationId_storageLocationId_fkey" FOREIGN KEY ("organizationId", "storageLocationId") REFERENCES "EnterpriseStorageLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockMovement_organizationId_warehouseId_fkey' AND conrelid = '"EnterpriseStockMovement"'::regclass) THEN
    ALTER TABLE "EnterpriseStockMovement" ADD CONSTRAINT "EnterpriseStockMovement_organizationId_warehouseId_fkey" FOREIGN KEY ("organizationId", "warehouseId") REFERENCES "EnterpriseWarehouse"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockTransfer_organizationId_destinationWarehous_fkey' AND conrelid = '"EnterpriseStockTransfer"'::regclass) THEN
    ALTER TABLE "EnterpriseStockTransfer" ADD CONSTRAINT "EnterpriseStockTransfer_organizationId_destinationWarehous_fkey" FOREIGN KEY ("organizationId", "destinationWarehouseId") REFERENCES "EnterpriseWarehouse"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockTransfer_organizationId_sourceWarehouseId_fkey' AND conrelid = '"EnterpriseStockTransfer"'::regclass) THEN
    ALTER TABLE "EnterpriseStockTransfer" ADD CONSTRAINT "EnterpriseStockTransfer_organizationId_sourceWarehouseId_fkey" FOREIGN KEY ("organizationId", "sourceWarehouseId") REFERENCES "EnterpriseWarehouse"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockTransferLine_organizationId_inventoryItemId_fkey' AND conrelid = '"EnterpriseStockTransferLine"'::regclass) THEN
    ALTER TABLE "EnterpriseStockTransferLine" ADD CONSTRAINT "EnterpriseStockTransferLine_organizationId_inventoryItemId_fkey" FOREIGN KEY ("organizationId", "inventoryItemId") REFERENCES "EnterpriseInventoryItem"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStockTransferLine_organizationId_stockTransferId_fkey' AND conrelid = '"EnterpriseStockTransferLine"'::regclass) THEN
    ALTER TABLE "EnterpriseStockTransferLine" ADD CONSTRAINT "EnterpriseStockTransferLine_organizationId_stockTransferId_fkey" FOREIGN KEY ("organizationId", "stockTransferId") REFERENCES "EnterpriseStockTransfer"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStorageLocation_organizationId_parentLocationId_fkey' AND conrelid = '"EnterpriseStorageLocation"'::regclass) THEN
    ALTER TABLE "EnterpriseStorageLocation" ADD CONSTRAINT "EnterpriseStorageLocation_organizationId_parentLocationId_fkey" FOREIGN KEY ("organizationId", "parentLocationId") REFERENCES "EnterpriseStorageLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseStorageLocation_organizationId_warehouseId_fkey' AND conrelid = '"EnterpriseStorageLocation"'::regclass) THEN
    ALTER TABLE "EnterpriseStorageLocation" ADD CONSTRAINT "EnterpriseStorageLocation_organizationId_warehouseId_fkey" FOREIGN KEY ("organizationId", "warehouseId") REFERENCES "EnterpriseWarehouse"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseTimesheet_organizationId_employeeId_fkey' AND conrelid = '"EnterpriseTimesheet"'::regclass) THEN
    ALTER TABLE "EnterpriseTimesheet" ADD CONSTRAINT "EnterpriseTimesheet_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseTimesheetEntry_organizationId_timesheetId_fkey' AND conrelid = '"EnterpriseTimesheetEntry"'::regclass) THEN
    ALTER TABLE "EnterpriseTimesheetEntry" ADD CONSTRAINT "EnterpriseTimesheetEntry_organizationId_timesheetId_fkey" FOREIGN KEY ("organizationId", "timesheetId") REFERENCES "EnterpriseTimesheet"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseWarehouse_organizationId_siteId_fkey' AND conrelid = '"EnterpriseWarehouse"'::regclass) THEN
    ALTER TABLE "EnterpriseWarehouse" ADD CONSTRAINT "EnterpriseWarehouse_organizationId_siteId_fkey" FOREIGN KEY ("organizationId", "siteId") REFERENCES "EnterpriseSite"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EnterpriseWorkSchedule_organizationId_employeeId_fkey' AND conrelid = '"EnterpriseWorkSchedule"'::regclass) THEN
    ALTER TABLE "EnterpriseWorkSchedule" ADD CONSTRAINT "EnterpriseWorkSchedule_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "EnterpriseEmployee"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
