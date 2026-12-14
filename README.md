# Mi Negocio — ERP para tu tienda

Aplicación web completa para administrar una tienda pequeña: **punto de venta, inventario, compras, clientes, fiados, proveedores, gastos, caja y reportes**, con manejo separado de **USD y CUP**.

Stack: **Next.js 16 + Prisma + SQLite**, interfaz en español con diseño **Soft UI**, tema claro/oscuro y navegación adaptada a móvil.

## Módulos

- **Inicio**: resumen del negocio con ventas, ganancia neta, cuentas por cobrar, gastos, valor del inventario, alertas de stock y vencimientos, últimas ventas y gráfica de tendencia.
- **Vender (POS)**: pantalla de punto de venta con búsqueda, carrito, cambio de moneda, cobro en efectivo, transferencia o fiado con adelanto, cálculo de cambio y acceso al historial.
- **Ventas**: historial filtrable por período, moneda y método de pago; detalle de cada operación, ganancia real, saldo pendiente y eliminación con reversión de stock.
- **Productos**: catálogo con SKU, categoría, unidad, stock actual y mínimo, costo, precio, margen automático, moneda y vencimiento.
- **Vencimientos**: agrupados en vencidos, esta semana, 30 días y más adelante, con valor en riesgo.
- **Compras**: entradas de mercancía vinculadas a proveedores; aumentan el stock y controlan la reinversión.
- **Pérdidas / mermas**: vencidos, dañados, roturas, extravíos o consumo propio; descuentan stock y registran el valor perdido.
- **Clientes y fiados**: cuentas por cobrar por cliente y moneda, adelantos, abonos, historial y estado de cuenta.
- **Proveedores**: datos de contacto, compras acumuladas y últimas compras por proveedor.
- **Gastos**: alquiler, salarios, electricidad, agua, internet, transporte, impuestos, mantenimiento y otros; desglose por categoría.
- **Caja**: apertura de turno con fondo inicial, cálculo automático de lo esperado por moneda, cierre con conteo real y diferencias, historial de cuadres.
- **Reportes**: ventas, costo, gastos, pérdidas, compras y ganancia neta por semana y por mes; tendencia de 6 meses, productos estrella, métodos de pago y gastos por categoría.

## Ejecutar

```bash
cd C:\Users\aleja\Documents\GitHub\negocio
npm run dev
```

Abre **http://localhost:3000**.

La base de datos incluida (`prisma/dev.db`) conserva los datos existentes. Para recrearla desde cero con datos de demostración:

```bash
npx prisma db push --force-reset
npm run db:seed
```

Para explorar la base de datos:

```bash
npm run db:studio
```

## Reglas del negocio

- Cada producto y movimiento guarda su propia moneda; los totales de CUP y USD nunca se mezclan.
- Las ventas y compras descuentan o aumentan el stock automáticamente. Eliminar un movimiento revierte el stock.
- El costo se guarda al momento de vender, así la ganancia no cambia si luego se actualiza el precio del producto.
- Una venta fiada requiere cliente y permite registrar un adelanto. El saldo pendiente se calcula con los abonos posteriores.
- La ganancia neta descuenta costo de venta, pérdidas y gastos. Las compras no se restan como gasto: se convierten en inventario.
- El efectivo esperado en caja suma el fondo inicial, ventas y cobros en efectivo, y resta compras y gastos en efectivo dentro del turno.
- Los datos se guardan localmente en `prisma/dev.db`.

## Migrar a PostgreSQL

1. Instala PostgreSQL y crea la base de datos `negocio`.
2. Cambia el proveedor en `prisma/schema.prisma`:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

3. Actualiza `.env`:

```
DATABASE_URL="postgresql://postgres:TU_PASSWORD@localhost:5432/negocio?schema=public"
```

4. Aplica el esquema y regenera el cliente:

```bash
npx prisma db push
npx prisma generate
```

## Comandos útiles

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción |
| `npm run lint` | Verificar código |
| `npm run db:push` | Crear/actualizar tablas |
| `npm run db:studio` | Explorador visual de la BD |
| `npm run db:seed` | Datos de ejemplo completos |
