import { Dashboard } from "@/components/dashboard/Dashboard";

export default async function VideoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Dashboard id={id} />;
}
