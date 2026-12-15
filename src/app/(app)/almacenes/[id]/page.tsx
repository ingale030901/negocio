import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { connection } from "next/server";
import { ensureInventorySetup } from "@/lib/inventory";
import { getWarehouseDetailData } from "@/lib/warehouse-detail";
import { AppShell } from "@/components/app-shell";
import { EmptyState } from "@/components/empty-state";
import { LoadingState } from "@/components/loading-state";
import { Button } from "@/components/ui/button";
import { WarehouseDetailClient } from "./WarehouseDetailClient";

export const instant = false;

async function getData(id: string) {
  await connection();
  try {
    await ensureInventorySetup();
    return await getWarehouseDetailData(id);
  } catch (error) {
    console.error("[almacen] getData falló:", error);
    return null;
  }
}

async function WarehouseDetailContent({ id }: { id: string }) {
  const data = await getData(id);

  if (!data) {
    return (
      <EmptyState
        title="No se pudo cargar el almacén"
        text="Revisa la conexión con la base de datos y vuelve a intentarlo."
        action={
          <Button variant="outline" asChild>
            <Link href="/almacenes">
              <ArrowLeft />
              Volver a almacenes
            </Link>
          </Button>
        }
      />
    );
  }

  if (data.missing) {
    return (
      <EmptyState
        title="Almacén no encontrado"
        text="Esta ubicación ya no existe o fue eliminada."
        action={
          <Button variant="outline" asChild>
            <Link href="/almacenes">
              <ArrowLeft />
              Volver a almacenes
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <WarehouseDetailClient
      warehouse={data.warehouse}
      warehouses={data.warehouses}
      products={data.products}
      employees={data.employees}
      categories={data.categories}
      movements={data.movements}
      levels={data.levels}
      recipes={data.recipes}
    />
  );
}

async function WarehouseLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WarehouseDetailContent id={id} />;
}

export default function WarehouseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AppShell>
      <Suspense fallback={<LoadingState rows={5} />}>
        <WarehouseLoader params={params} />
      </Suspense>
    </AppShell>
  );
}
