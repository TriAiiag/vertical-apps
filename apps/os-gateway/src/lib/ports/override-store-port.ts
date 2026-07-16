export interface OverrideAuditLog {
    admin_ip: string;
    farmer_id: string | null;
    original_advice: string;
    overridden_to: string;
    reason: string;
}

export interface OverrideStorePort {
    saveOverride(log: OverrideAuditLog): Promise<void>;
}
