import {
  BadgePercent,
  CalendarClock,
  ChartColumn,
  ChefHat,
  Landmark,
  LayoutDashboard,
  ReceiptText,
  ScanBarcode,
  ShieldCheck,
  ShoppingCart,
  TriangleAlert,
  Truck,
  Users,
  UsersRound,
  Wallet,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  description: string;
  badge?: string;
  adminOnly?: boolean;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Día a día",
    items: [
      {
        href: "/",
        label: "Inicio",
        icon: LayoutDashboard,
        description: "Resumen general del negocio",
      },
      {
        href: "/vender",
        label: "Vender",
        icon: ScanBarcode,
        description: "Punto de venta rápido",
        badge: "POS",
      },
      {
        href: "/caja",
        label: "Caja",
        icon: Landmark,
        description: "Apertura, cierre y efectivo",
      },
    ],
  },
  {
    label: "Inventario",
    items: [
      {
        href: "/almacenes",
        label: "Almacenes e IPV",
        icon: Warehouse,
        description: "Stock por almacén, productos y entradas",
      },
      {
        href: "/elaboracion",
        label: "Elaboración",
        icon: ChefHat,
        description: "Fichas técnicas, recetas y producción",
      },
      {
        href: "/compras",
        label: "Compras",
        icon: ShoppingCart,
        description: "Entrada de mercancía y proveedores",
      },
      {
        href: "/perdidas",
        label: "Pérdidas",
        icon: TriangleAlert,
        description: "Mermas, roturas y vencidos",
      },
      {
        href: "/vencimientos",
        label: "Vencimientos",
        icon: CalendarClock,
        description: "Productos próximos a caducar",
      },
    ],
  },
  {
    label: "Operaciones",
    items: [
      {
        href: "/ventas",
        label: "Ventas",
        icon: Wallet,
        description: "Historial, órdenes abiertas y notas",
      },
      {
        href: "/gastos",
        label: "Gastos",
        icon: ReceiptText,
        description: "Gastos fijos y operativos",
      },
      {
        href: "/impuestos",
        label: "Impuestos",
        icon: BadgePercent,
        description: "Vencimientos y pagos de impuestos",
      },
    ],
  },
  {
    label: "Personas",
    items: [
      {
        href: "/clientes",
        label: "Clientes",
        icon: Users,
        description: "Fiados, cobros y cartera",
      },
      {
        href: "/proveedores",
        label: "Proveedores",
        icon: Truck,
        description: "Contactos y compras por proveedor",
      },
      {
        href: "/empleados",
        label: "Empleados",
        icon: UsersRound,
        description: "Equipo, turnos, salarios y pagos",
      },
    ],
  },
  {
    label: "Análisis",
    items: [
      {
        href: "/reportes",
        label: "Reportes",
        icon: ChartColumn,
        description: "Resultados por semana y mes",
      },
    ],
  },
  {
    label: "Administración",
    items: [
      {
        href: "/admin",
        label: "Panel de administración",
        icon: ShieldCheck,
        description: "Usuarios, roles, tasa de cambio y actividad",
        adminOnly: true,
      },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items);

const MOBILE_HREFS = ["/", "/vender", "/ventas", "/caja", "/reportes"];

export const MOBILE_NAV: NavItem[] = MOBILE_HREFS.map(
  (href) => NAV_ITEMS.find((item) => item.href === href) ?? NAV_ITEMS[0]
);

export function findNavItem(pathname: string): NavItem | undefined {
  return (
    NAV_ITEMS.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) ?? NAV_ITEMS[0]
  );
}
