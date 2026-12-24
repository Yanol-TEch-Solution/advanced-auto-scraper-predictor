import type { Metadata } from "next";
import { CatalogPage } from "@/components/catalog/CatalogPage";
import type { SearchParams } from "@/lib/validators/search-params";

export const metadata: Metadata = { title: "Medical Devices · EFDA Import Permits Explorer" };

export default function MedicalDevicesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <CatalogPage
      title="Medical Devices"
      noun="medical devices"
      path="/medical-devices"
      submodule="MD"
      searchParams={searchParams}
    />
  );
}
