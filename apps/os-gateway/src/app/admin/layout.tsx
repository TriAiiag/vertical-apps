"use client"

import { AdminGate } from "./admin-gate";
import { FarmerAppShell } from "../../components/shared/smart-farmer-systems";

export default function AdminLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <FarmerAppShell>
            <AdminGate>{children}</AdminGate>
        </FarmerAppShell>
    );
}
