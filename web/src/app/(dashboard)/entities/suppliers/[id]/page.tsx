import { EntityProfileView } from "@/components/EntityProfileView";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EntityProfileView kind="suppliers" params={params} />;
}
