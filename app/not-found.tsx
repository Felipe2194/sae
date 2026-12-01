import Link from "next/link";
import { Button } from "@/components/ui/button";
import { MascotaTigre } from "@/components/features/mascota-tigre";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="border-border/60 bg-card/70 flex w-full max-w-md flex-col items-center gap-2 rounded-2xl border px-8 py-12 text-center shadow-lg">
        <div className="bg-primary/10 mb-3 flex size-52 items-end justify-center rounded-full">
          <MascotaTigre variante="404" className="h-auto max-h-48 w-56 max-w-none object-contain" />
        </div>
        <p className="text-primary text-lg font-bold">404</p>
        <h1 className="text-2xl font-semibold">Página no encontrada</h1>
        <p className="text-muted-foreground max-w-sm text-base text-balance">
          La página que buscás no existe o fue movida.
        </p>
        <Button className="mt-4 h-11 px-6 text-base" nativeButton={false} render={<Link href="/hoy" />}>
          Volver al inicio
        </Button>
      </div>
    </div>
  );
}
