import type { Metadata } from "next";
import { CatalogPage } from "@/components/catalog/CatalogPage";
import type { SearchParams } from "@/lib/validators/search-params";

export const metadata: Metadata = { title: "Medicines · EFDA Import Permits Explorer" };

export default function MedicinesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <CatalogPage
      title="Medicines"
      noun="medicines"
      path="/medicines"
      submodule="MDCN"
      searchParams={searchParams}
    />
  );
}
