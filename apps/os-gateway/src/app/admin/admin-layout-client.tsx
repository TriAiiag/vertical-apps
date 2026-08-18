"use client"

import { AdminGate } from "./admin-gate";
import { FarmerAppShell } from "../../components/shared/smart-farmer-systems";

export default function AdminLayoutClient({
    children,
    skipGate = false,
}: {
    children: React.ReactNode;
    skipGate?: boolean;
}) {
    if (skipGate) {
        return <FarmerAppShell>{children}</FarmerAppShell>;
    }

    return (
        <FarmerAppShell>
            <AdminGate>{children}</AdminGate>
        </FarmerAppShell>
    );
}
