import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

const prisma = new PrismaClient();

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date();
const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const BUSINESS_UTC_OFFSET_HOURS = 5;

function daysAgo(days, hour = 10, minute = 0) {
  // Construye la fecha en hora de Cuba (UTC-5) para que coincida con el
  // formato fijo del cliente y no dependa del horario de verano del sistema.
  const localNow = new Date(
    NOW.getTime() - BUSINESS_UTC_OFFSET_HOURS * 60 * 60 * 1000
  );
  return new Date(
    Date.UTC(
      localNow.getUTCFullYear(),
      localNow.getUTCMonth(),
      localNow.getUTCDate() - days,
      hour + BUSINESS_UTC_OFFSET_HOURS,
      minute,
      0,
      0
    )
  );
}

function daysAhead(days, hour = 10) {
  return daysAgo(-days, hour);
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function totalOf(lines) {
  return round2(
    lines.reduce((acc, line) => acc + line.quantity * line.unitPrice, 0)
  );
}

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function monthPeriod(monthsAgo) {
  const start = new Date(NOW.getFullYear(), NOW.getMonth() - monthsAgo, 1);
  const end = new Date(NOW.getFullYear(), NOW.getMonth() - monthsAgo + 1, 1);
  return {
    start,
    end,
    label: `${MONTHS[start.getMonth()]} ${start.getFullYear()}`,
  };
}

function quarterPeriod(monthsAgo = 3) {
  const reference = new Date(NOW.getFullYear(), NOW.getMonth() - monthsAgo, 1);
  const quarter = Math.floor(reference.getMonth() / 3);
  const start = new Date(reference.getFullYear(), quarter * 3, 1);
  const end = new Date(reference.getFullYear(), quarter * 3 + 3, 1);
  return {
    start,
    end,
    label: `T${quarter + 1} ${start.getFullYear()}`,
  };
}

async function wipeDatabase() {
  console.log("Limpiando datos anteriores...");
  await prisma.session.deleteMany();
  await prisma.dailySummaryLine.deleteMany();
  await prisma.dailySummary.deleteMany();
  await prisma.cashDenominationCount.deleteMany();
  await prisma.movementPayment.deleteMany();
  await prisma.movementItem.deleteMany();
  await prisma.stockMovement.deleteMany();
  await prisma.tax.deleteMany();
  await prisma.customerPayment.deleteMany();
  await prisma.movement.deleteMany();
  await prisma.expense.deleteMany();
  await prisma.cashSession.deleteMany();
  await prisma.workShift.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.employeeRole.deleteMany();
  await prisma.recipeItem.deleteMany();
  await prisma.recipe.deleteMany();
  await prisma.stockLevel.deleteMany();
  await prisma.product.deleteMany();
  await prisma.category.deleteMany();
  await prisma.warehouse.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.user.deleteMany();
  await prisma.account.deleteMany();
}

async function ensureUser({ name, email, password, role, accountId }) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (accountId && !existing.accountId) {
      return prisma.user.update({
        where: { id: existing.id },
        data: { accountId },
      });
    }
    return existing;
  }
  return prisma.user.create({
    data: {
      name,
      email,
      passwordHash: hashPassword(password),
      role,
      active: true,
      accountId,
      lastLoginAt: daysAgo(1, 8),
    },
  });
}

async function main() {
  const reset = process.argv.includes("--reset");
  const existingProducts = await prisma.product.count();

  if (existingProducts > 0 && !reset) {
    console.log(
      "Ya hay datos en la base. Usa `node prisma/seed.mjs --reset` para reconstruir la demo completa."
    );
    return;
  }

  if (reset) await wipeDatabase();

  console.log("Sembrando datos de demostración...");

  const account = await prisma.account.create({
    data: {
      name: "Kchiin",
      slug: "kchiin",
      usdToCupRate: 320,
      phone: "+53 5555 0100",
      address: "Calle 23 #456, Vedado, La Habana",
    },
  });

  await ensureUser({
    name: "Alejandro García",
    email: "admin@negocio.cu",
    password: "Negocio2026!",
    role: "ADMIN",
    accountId: account.id,
  });
  await ensureUser({
    name: "María López",
    email: "caja@negocio.cu",
    password: "Caja2026!",
    role: "CASHIER",
    accountId: account.id,
  });

  /* ------------------------------- Categorías ------------------------------ */

  const categoryNames = [
    "Alimentos",
    "Bebidas",
    "Limpieza",
    "Snacks",
    "Materias primas",
    "Elaborados",
  ];
  const categories = {};
  for (const name of categoryNames) {
    categories[name] = await prisma.category.create({ data: { name } });
  }

  /* -------------------------------- Almacenes ------------------------------ */

  const main = await prisma.warehouse.create({
    data: {
      name: "Almacén principal",
      type: "WAREHOUSE",
      address: "Local principal, planta baja",
      notes: "Centro de recepción de compras y resguardo general.",
      createdAt: daysAgo(230),
    },
  });
  const store = await prisma.warehouse.create({
    data: {
      name: "Piso de venta (IPV)",
      type: "STORE",
      notes: "Inventario listo para la venta en el punto de venta.",
      createdAt: daysAgo(230),
    },
  });
  const back = await prisma.warehouse.create({
    data: {
      name: "Almacén trasero",
      type: "WAREHOUSE",
      address: "Pasillo trasero del local",
      notes: "Reserva para reponer el piso de venta.",
      createdAt: daysAgo(230),
    },
  });
  const deposit = await prisma.warehouse.create({
    data: {
      name: "Depósito",
      type: "WAREHOUSE",
      address: "Local anexo",
      notes: "Compras al por mayor y productos de baja rotación.",
      createdAt: daysAgo(230),
    },
  });
  const production = await prisma.warehouse.create({
    data: {
      name: "Área de elaboración",
      type: "PRODUCTION",
      notes: "Insumos y elaboración de pizzas, panes y sándwiches.",
      createdAt: daysAgo(230),
    },
  });
  const kitchen = await prisma.warehouse.create({
    data: {
      name: "Cocina de producción",
      type: "WAREHOUSE",
      notes: "Preparación de salsas y mise en place.",
      createdAt: daysAgo(230),
    },
  });

  const warehouses = { main, store, back, deposit, production, kitchen };

  /* ------------------------------ Roles y equipo --------------------------- */

  const roleAdmin = await prisma.employeeRole.create({
    data: {
      name: "Administrador",
      salary: 6500,
      salaryCurrency: "CUP",
      areas: "Dirección, Compras, Finanzas",
      notes: "Responsable de la operación general.",
    },
  });
  const roleSeller = await prisma.employeeRole.create({
    data: {
      name: "Vendedor",
      salary: 3500,
      salaryCurrency: "CUP",
      areas: "Ventas, Caja",
    },
  });
  const roleCashier = await prisma.employeeRole.create({
    data: {
      name: "Cajero",
      salary: 3800,
      salaryCurrency: "CUP",
      areas: "Caja, Ventas",
    },
  });
  const roleStock = await prisma.employeeRole.create({
    data: {
      name: "Almacenero",
      salary: 2800,
      salaryCurrency: "CUP",
      areas: "Almacén, Inventario",
    },
  });
  const roleCook = await prisma.employeeRole.create({
    data: {
      name: "Cocinero",
      salary: 4200,
      salaryCurrency: "CUP",
      areas: "Elaboración, Cocina",
    },
  });

  const employees = {};
  employees.yordan = await prisma.employee.create({
    data: {
      name: "Yordan Pérez",
      position: roleSeller.name,
      roleId: roleSeller.id,
      phone: "+53 5555 1100",
      email: "yordan@negocio.cu",
      address: "Calle 23 #456",
      salary: roleSeller.salary,
      salaryCurrency: roleSeller.salaryCurrency,
      payFrequency: "MONTHLY",
      paymentMethod: "CASH",
      workMode: "FULL_TIME",
      status: "ACTIVE",
      hireDate: daysAgo(420),
      notes: "Abre y cierra la caja habitualmente.",
    },
  });
  employees.maria = await prisma.employee.create({
    data: {
      name: "María López",
      position: roleCashier.name,
      roleId: roleCashier.id,
      phone: "+53 5555 2300",
      email: "maria@negocio.cu",
      address: "Reparto Vista Alegre",
      salary: roleCashier.salary,
      salaryCurrency: roleCashier.salaryCurrency,
      payFrequency: "MONTHLY",
      paymentMethod: "TRANSFER",
      workMode: "SHIFT",
      status: "ACTIVE",
      hireDate: daysAgo(260),
    },
  });
  employees.carlos = await prisma.employee.create({
    data: {
      name: "Carlos Díaz",
      position: roleStock.name,
      roleId: roleStock.id,
      phone: "+53 5555 4700",
      address: "Avenida Central 89",
      salary: roleStock.salary,
      salaryCurrency: roleStock.salaryCurrency,
      payFrequency: "WEEKLY",
      paymentMethod: "CASH",
      workMode: "PART_TIME",
      status: "ACTIVE",
      hireDate: daysAgo(130),
    },
  });
  employees.dayana = await prisma.employee.create({
    data: {
      name: "Dayana Suárez",
      position: roleCook.name,
      roleId: roleCook.id,
      phone: "+53 5555 8811",
      salary: roleCook.salary,
      salaryCurrency: roleCook.salaryCurrency,
      payFrequency: "MONTHLY",
      paymentMethod: "CASH",
      workMode: "FULL_TIME",
      status: "ACTIVE",
      hireDate: daysAgo(190),
      notes: "Encargada de la cocina y las fichas técnicas.",
    },
  });
  employees.luis = await prisma.employee.create({
    data: {
      name: "Luis Ramírez",
      position: roleAdmin.name,
      roleId: roleAdmin.id,
      phone: "+53 5555 9010",
      email: "luis@negocio.cu",
      salary: roleAdmin.salary,
      salaryCurrency: roleAdmin.salaryCurrency,
      payFrequency: "MONTHLY",
      paymentMethod: "TRANSFER",
      workMode: "FULL_TIME",
      status: "ACTIVE",
      hireDate: daysAgo(500),
    },
  });
  await prisma.employee.create({
    data: {
      name: "Pedro Santana",
      position: roleSeller.name,
      roleId: roleSeller.id,
      phone: "+53 5555 3300",
      salary: roleSeller.salary,
      salaryCurrency: roleSeller.salaryCurrency,
      payFrequency: "MONTHLY",
      paymentMethod: "CASH",
      workMode: "PART_TIME",
      status: "INACTIVE",
      hireDate: daysAgo(300),
      notes: "Causó baja hace tres meses.",
    },
  });

  /* -------------------------------- Productos ------------------------------ */

  const productDefs = [
    {
      key: "arroz",
      name: "Arroz 1kg",
      sku: "ARR-001",
      type: "SIMPLE",
      unit: "paquete",
      category: "Alimentos",
      cost: 120,
      sale: 150,
      currency: "CUP",
      min: 10,
      exp: 180,
      initial: 300,
      split: { store: 80, back: 40, deposit: 30 },
    },
    {
      key: "aceite",
      name: "Aceite de soya 1L",
      sku: "ACE-001",
      type: "SIMPLE",
      unit: "botella",
      category: "Alimentos",
      cost: 280,
      sale: 350,
      currency: "CUP",
      min: 5,
      exp: 5,
      initial: 140,
      split: { store: 40, back: 15, deposit: 10 },
    },
    {
      key: "azucar",
      name: "Azúcar 1kg",
      sku: "AZU-001",
      type: "SIMPLE",
      unit: "paquete",
      category: "Alimentos",
      cost: 140,
      sale: 180,
      currency: "CUP",
      min: 10,
      exp: 240,
      initial: 260,
      split: { store: 70, back: 30, deposit: 20 },
    },
    {
      key: "cafe",
      name: "Café molido 250g",
      sku: "CAF-001",
      type: "SIMPLE",
      unit: "paquete",
      category: "Alimentos",
      cost: 380,
      sale: 480,
      currency: "CUP",
      min: 6,
      exp: 120,
      initial: 120,
      split: { store: 35, back: 10, deposit: 5 },
    },
    {
      key: "refresco",
      name: "Refresco 355ml",
      sku: "REF-001",
      type: "SIMPLE",
      unit: "lata",
      category: "Bebidas",
      cost: 45,
      sale: 60,
      currency: "CUP",
      min: 12,
      exp: 60,
      initial: 160,
      split: { store: 30, back: 20, deposit: 10 },
    },
    {
      key: "agua",
      name: "Agua 5L",
      sku: "AGU-001",
      type: "SIMPLE",
      unit: "botellón",
      category: "Bebidas",
      cost: 70,
      sale: 100,
      currency: "CUP",
      min: 6,
      exp: 30,
      initial: 400,
      split: { store: 50, back: 20, deposit: 10, production: 150 },
    },
    {
      key: "jabon",
      name: "Jabón en barra",
      sku: "JAB-001",
      type: "SIMPLE",
      unit: "barra",
      category: "Limpieza",
      cost: 35,
      sale: 50,
      currency: "CUP",
      min: 8,
      exp: null,
      initial: 120,
      split: { store: 30, back: 15, deposit: 5 },
    },
    {
      key: "detergente",
      name: "Detergente 1kg",
      sku: "DET-001",
      type: "SIMPLE",
      unit: "bolsa",
      category: "Limpieza",
      cost: 180,
      sale: 240,
      currency: "CUP",
      min: 5,
      exp: 720,
      initial: 80,
      split: { store: 20, back: 10 },
    },
    {
      key: "cerveza",
      name: "Cerveza nacional",
      sku: "CER-001",
      type: "SIMPLE",
      unit: "botella",
      category: "Bebidas",
      cost: 0.35,
      sale: 0.5,
      currency: "USD",
      min: 12,
      exp: 90,
      initial: 300,
      split: { store: 80, back: 40, deposit: 40 },
    },
    {
      key: "leche",
      name: "Leche en polvo 400g",
      sku: "LEC-001",
      type: "SIMPLE",
      unit: "lata",
      category: "Alimentos",
      cost: 1.2,
      sale: 1.75,
      currency: "USD",
      min: 5,
      exp: -2,
      initial: 60,
      split: { store: 14, back: 10, deposit: 6 },
    },
    {
      key: "galletas",
      name: "Galletas de chocolate",
      sku: "GAL-001",
      type: "SIMPLE",
      unit: "paquete",
      category: "Snacks",
      cost: 0.6,
      sale: 0.9,
      currency: "USD",
      min: 8,
      exp: 15,
      initial: 130,
      split: { store: 50, back: 20, deposit: 10 },
    },
    {
      key: "atun",
      name: "Atún en lata",
      sku: "ATU-001",
      type: "SIMPLE",
      unit: "lata",
      category: "Alimentos",
      cost: 1.1,
      sale: 1.6,
      currency: "USD",
      min: 6,
      exp: 300,
      initial: 80,
      split: { store: 20, back: 10, deposit: 5 },
    },
    {
      key: "harina",
      name: "Harina de trigo",
      sku: "MP-HAR",
      type: "INPUT",
      unit: "kg",
      category: "Materias primas",
      cost: 90,
      sale: 0,
      currency: "CUP",
      min: 20,
      exp: null,
      initial: 340,
      split: { production: 120 },
    },
    {
      key: "levadura",
      name: "Levadura seca",
      sku: "MP-LEV",
      type: "INPUT",
      unit: "sobre",
      category: "Materias primas",
      cost: 40,
      sale: 0,
      currency: "CUP",
      min: 10,
      exp: 90,
      initial: 280,
      split: { production: 120 },
    },
    {
      key: "tomate",
      name: "Tomate fresco",
      sku: "MP-TOM",
      type: "INPUT",
      unit: "kg",
      category: "Materias primas",
      cost: 60,
      sale: 0,
      currency: "CUP",
      min: 15,
      exp: 4,
      initial: 260,
      split: { kitchen: 180 },
    },
    {
      key: "cebolla",
      name: "Cebolla",
      sku: "MP-CEB",
      type: "INPUT",
      unit: "kg",
      category: "Materias primas",
      cost: 45,
      sale: 0,
      currency: "CUP",
      min: 15,
      exp: 20,
      initial: 170,
      split: { kitchen: 100 },
    },
    {
      key: "ajo",
      name: "Ajo",
      sku: "MP-AJO",
      type: "INPUT",
      unit: "kg",
      category: "Materias primas",
      cost: 80,
      sale: 0,
      currency: "CUP",
      min: 5,
      exp: 45,
      initial: 140,
      split: { kitchen: 100 },
    },
    {
      key: "queso",
      name: "Queso mozzarella",
      sku: "MP-QUE",
      type: "INPUT",
      unit: "kg",
      category: "Materias primas",
      cost: 350,
      sale: 0,
      currency: "CUP",
      min: 8,
      exp: 20,
      initial: 200,
      split: { production: 100 },
    },
    {
      key: "jamon",
      name: "Jamón cocido",
      sku: "MP-JAM",
      type: "INPUT",
      unit: "kg",
      category: "Materias primas",
      cost: 220,
      sale: 0,
      currency: "CUP",
      min: 5,
      exp: 15,
      initial: 120,
      split: { production: 60 },
    },
    {
      key: "mostaza",
      name: "Mostaza",
      sku: "MP-MOS",
      type: "INPUT",
      unit: "frasco",
      category: "Materias primas",
      cost: 180,
      sale: 0,
      currency: "CUP",
      min: 4,
      exp: 365,
      initial: 70,
      split: { production: 30 },
    },
    {
      key: "masa",
      name: "Masa de pizza",
      sku: "ELA-MAS",
      type: "ELABORATED",
      unit: "unidad",
      category: "Elaborados",
      cost: 120,
      sale: 220,
      currency: "CUP",
      min: 5,
      exp: 3,
      initial: 0,
      split: {},
    },
    {
      key: "salsa",
      name: "Salsa de tomate",
      sku: "ELA-SAL",
      type: "ELABORATED",
      unit: "porción",
      category: "Elaborados",
      cost: 100,
      sale: 180,
      currency: "CUP",
      min: 5,
      exp: 5,
      initial: 0,
      split: {},
    },
    {
      key: "pan",
      name: "Pan de sándwich",
      sku: "ELA-PAN",
      type: "ELABORATED",
      unit: "unidad",
      category: "Elaborados",
      cost: 90,
      sale: 160,
      currency: "CUP",
      min: 5,
      exp: 4,
      initial: 0,
      split: {},
    },
    {
      key: "pizza",
      name: "Pizza de queso",
      sku: "ELA-PIZ",
      type: "ELABORATED",
      unit: "unidad",
      category: "Elaborados",
      cost: 520,
      sale: 900,
      currency: "CUP",
      min: 4,
      exp: 2,
      initial: 0,
      split: {},
    },
    {
      key: "sandwich",
      name: "Sándwich cubano",
      sku: "ELA-SAN",
      type: "ELABORATED",
      unit: "unidad",
      category: "Elaborados",
      cost: 360,
      sale: 650,
      currency: "CUP",
      min: 4,
      exp: 2,
      initial: 0,
      split: {},
    },
  ];

  const products = {};
  for (const def of productDefs) {
    products[def.key] = await prisma.product.create({
      data: {
        name: def.name,
        sku: def.sku,
        type: def.type,
        unit: def.unit,
        categoryId: categories[def.category].id,
        quantity: 0,
        minStock: def.min,
        costPrice: def.cost,
        salePrice: def.sale,
        currency: def.currency,
        expirationDate:
          def.exp === null || def.exp === undefined
            ? null
            : daysAgo(-def.exp, 12),
        createdAt: daysAgo(220),
      },
    });
  }

  /* -------------------------------- Fichas --------------------------------- */

  const productKeyById = new Map(
    Object.entries(products).map(([key, product]) => [product.id, key])
  );
  const warehouseById = new Map(
    Object.values(warehouses).map((warehouse) => [warehouse.id, warehouse])
  );
  const recipeData = new Map();
  const productUnitById = new Map(
    Object.values(products).map((product) => [product.id, product.unit])
  );

  const unitFamilies = {
    mg: ["mass", 0.001],
    g: ["mass", 1],
    gr: ["mass", 1],
    kg: ["mass", 1000],
    ml: ["volume", 1],
    l: ["volume", 1000],
    lt: ["volume", 1000],
    u: ["count", 1],
    ud: ["count", 1],
    uds: ["count", 1],
    unidad: ["count", 1],
    unidades: ["count", 1],
    docena: ["count", 12],
    par: ["count", 2],
  };

  function normalizeSeedUnit(unit) {
    return String(unit ?? "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function convertSeedUnit(quantity, from, to) {
    const fromKey = normalizeSeedUnit(from);
    const toKey = normalizeSeedUnit(to);
    if (!fromKey || !toKey || fromKey === toKey) return quantity;
    const source = unitFamilies[fromKey];
    const target = unitFamilies[toKey];
    if (!source || !target || source[0] !== target[0]) return quantity;
    return (quantity * source[1]) / target[1];
  }

  async function createRecipe(productKey, warehouse, lines, notes) {
    const product = products[productKey];
    const normalizedLines = lines.map(([inputKey, quantity, unit]) => ({
      inputKey,
      quantity,
      unit: unit ?? products[inputKey].unit,
    }));
    const recipe = await prisma.recipe.create({
      data: {
        name: `Ficha de ${product.name}`,
        productId: product.id,
        warehouseId: warehouse.id,
        notes,
        active: true,
        createdAt: daysAgo(210),
        items: {
          create: normalizedLines.map((line) => ({
            productId: products[line.inputKey].id,
            quantity: line.quantity,
            unit: line.unit,
          })),
        },
      },
    });
    recipeData.set(product.id, {
      productId: product.id,
      warehouseId: warehouse.id,
      active: true,
      items: normalizedLines.map((line) => ({
        productId: products[line.inputKey].id,
        quantity: line.quantity,
        unit: line.unit,
      })),
    });
    return recipe;
  }

  await createRecipe(
    "masa",
    production,
    [
      ["harina", 250, "g"],
      ["levadura", 1, "sobre"],
      ["agua", 1, "botellón"],
    ],
    "Masa base de 250 g de harina (0.25 kg en stock). Rinde una unidad."
  );
  await createRecipe(
    "salsa",
    kitchen,
    [
      ["tomate", 2],
      ["cebolla", 1],
      ["ajo", 1],
    ],
    "Salsa base cocinada a fuego lento."
  );
  await createRecipe(
    "pan",
    production,
    [
      ["harina", 300, "g"],
      ["levadura", 1, "sobre"],
      ["agua", 1, "botellón"],
    ],
    "Pan suave para sándwiches con 300 g de harina."
  );
  await createRecipe(
    "pizza",
    production,
    [
      ["masa", 1],
      ["salsa", 1],
      ["queso", 250, "g"],
    ],
    "Ficha anidada: usa masa y salsa como sub-fichas y 250 g de queso."
  );
  await createRecipe(
    "sandwich",
    production,
    [
      ["pan", 1],
      ["jamon", 120, "g"],
      ["queso", 60, "g"],
      ["mostaza", 1],
    ],
    "Ficha anidada con pan de elaboración propia."
  );

  function expandRequirements(productId, quantity, visited = new Set()) {
    const recipe = recipeData.get(productId);
    if (!recipe || !recipe.active || quantity <= 0) return [];
    const nextVisited = new Set(visited);
    nextVisited.add(productId);
    const requirements = [];
    for (const item of recipe.items) {
      const targetUnit = productUnitById.get(item.productId);
      const converted = convertSeedUnit(
        item.quantity,
        item.unit ?? targetUnit,
        targetUnit
      );
      const amount =
        Math.round(converted * quantity * 1_000_000) / 1_000_000;
      if (amount <= 0) continue;
      const subRecipe = recipeData.get(item.productId);
      if (subRecipe?.active && !nextVisited.has(item.productId)) {
        requirements.push(
          ...expandRequirements(item.productId, amount, nextVisited)
        );
      } else {
        requirements.push({
          productId: item.productId,
          warehouseId: recipe.warehouseId,
          quantity: amount,
        });
      }
    }
    return requirements;
  }

  /* ------------------------------ Stock ledger ----------------------------- */

  const stock = new Map();
  const stockEvents = [];
  let productionSequence = 0;

  const stockKey = (productId, warehouseId) => `${warehouseId}:${productId}`;

  function addStock(productKey, warehouse, quantity, options = {}) {
    const product = products[productKey];
    const key = stockKey(product.id, warehouse.id);
    const next = (stock.get(key) ?? 0) + quantity;
    if (next < 0) {
      throw new Error(
        `Stock negativo de ${product.name} en ${warehouse.name}: ${next}`
      );
    }
    stock.set(key, next);
    if (quantity === 0) return;
    stockEvents.push({
      type: options.type ?? "ENTRY",
      productId: product.id,
      quantity: Math.abs(quantity),
      fromWarehouseId: quantity < 0 ? warehouse.id : null,
      toWarehouseId: quantity > 0 ? warehouse.id : null,
      unitCost: options.unitCost ?? product.costPrice,
      referenceType: options.referenceType ?? null,
      referenceId: options.referenceId ?? null,
      notes: options.notes ?? null,
      date: options.date ?? daysAgo(200),
      employeeId: options.employeeId ?? employees.carlos.id,
    });
  }

  function consumeStock(productKey, warehouse, quantity, options = {}) {
    addStock(productKey, warehouse, -quantity, options);
  }

  function transferStock(productKey, from, to, quantity, options = {}) {
    consumeStock(productKey, from, quantity, {
      ...options,
      type: "TRANSFER",
      notes: options.notes ?? `Transferencia a ${to.name}`,
    });
    addStock(productKey, to, quantity, {
      ...options,
      type: "TRANSFER",
      notes: options.notes ?? `Transferencia desde ${from.name}`,
    });
  }

  // Saldo inicial de cada producto en el almacén principal.
  for (const def of productDefs) {
    if (def.initial > 0) {
      addStock(def.key, main, def.initial, {
        type: "ENTRY",
        notes: "Saldo inicial del inventario",
        date: daysAgo(215, 8),
        employeeId: employees.carlos.id,
      });
    }
  }

  // Distribución inicial entre las ubicaciones.
  for (const def of productDefs) {
    for (const [warehouseKey, quantity] of Object.entries(def.split)) {
      if (quantity <= 0) continue;
      transferStock(def.key, main, warehouses[warehouseKey], quantity, {
        date: daysAgo(210, 9),
        notes: `Distribución inicial a ${warehouses[warehouseKey].name}`,
      });
    }
  }

  // Reposiciones intermedias para tener historial de transferencias.
  const replenishments = [
    {
      days: 60,
      lines: [
        ["arroz", 30],
        ["azucar", 20],
        ["aceite", 10],
        ["refresco", 10],
        ["agua", 20],
        ["jabon", 10],
      ],
      to: store,
    },
    {
      days: 60,
      lines: [
        ["cerveza", 30],
        ["galletas", 20],
        ["leche", 6],
        ["atun", 10],
      ],
      to: store,
    },
    {
      days: 75,
      lines: [
        ["harina", 60],
        ["levadura", 40],
        ["queso", 30],
        ["agua", 20],
      ],
      to: production,
    },
    {
      days: 30,
      lines: [
        ["harina", 40],
        ["levadura", 30],
        ["agua", 30],
        ["queso", 40],
      ],
      to: production,
    },
    {
      days: 28,
      lines: [
        ["tomate", 40],
        ["cebolla", 20],
        ["ajo", 20],
      ],
      to: kitchen,
    },
    {
      days: 12,
      lines: [
        ["jamon", 20],
        ["mostaza", 10],
      ],
      to: production,
    },
  ];

  for (const replenishment of replenishments) {
    for (const [key, quantity] of replenishment.lines) {
      transferStock(key, main, replenishment.to, quantity, {
        date: daysAgo(replenishment.days, 9),
        notes: `Reposición de ${products[key].name}`,
      });
    }
  }

  /* ------------------------------ Producción ------------------------------- */

  async function produce(productKey, quantity, days, outputWarehouse, employeeId) {
    const product = products[productKey];
    const date = daysAgo(days, 8);
    const batchId = `seed-prod-${++productionSequence}`;
    const requirements = expandRequirements(product.id, quantity);

    for (const requirement of requirements) {
      const warehouse = warehouseById.get(requirement.warehouseId);
      const inputKey = productKeyById.get(requirement.productId);
      consumeStock(inputKey, warehouse, requirement.quantity, {
        type: "PRODUCTION",
        referenceType: "PRODUCTION",
        referenceId: batchId,
        notes: `Insumo para ${quantity} × ${product.name}`,
        date,
        employeeId,
      });
    }

    addStock(productKey, outputWarehouse, quantity, {
      type: "PRODUCTION",
      referenceType: "PRODUCTION",
      referenceId: batchId,
      notes: `Elaboración de ${quantity} × ${product.name}`,
      date,
      employeeId,
      unitCost: product.costPrice,
    });
    return batchId;
  }

  /* ------------------------------- Contactos ------------------------------- */

  const customers = {};
  customers.ana = await prisma.customer.create({
    data: {
      name: "Ana González",
      phone: "+53 5555 0415",
      address: "Avenida Central 89",
      notes: "Clienta frecuente. Prefiere pagar los viernes.",
      createdAt: daysAgo(200),
    },
  });
  customers.carlos = await prisma.customer.create({
    data: {
      name: "Carlos Ruiz",
      phone: "+53 5555 0232",
      address: "Reparto Vista Alegre",
      notes: "Compra fiado y abona semanalmente.",
      createdAt: daysAgo(180),
    },
  });
  customers.maria = await prisma.customer.create({
    data: {
      name: "María Pérez",
      phone: "+53 5555 0101",
      address: "Calle 23 #456",
      createdAt: daysAgo(170),
    },
  });
  customers.jose = await prisma.customer.create({
    data: {
      name: "José Rodríguez",
      phone: "+53 5555 7744",
      address: "Carretera del Este km 3",
      notes: "Cuenta vencida: revisar antes de fiar de nuevo.",
      createdAt: daysAgo(140),
    },
  });
  customers.lucia = await prisma.customer.create({
    data: {
      name: "Lucía Fernández",
      phone: "+53 5555 5522",
      address: "Calle 8 #120",
      createdAt: daysAgo(90),
    },
  });
  customers.pedro = await prisma.customer.create({
    data: {
      name: "Pedro Martínez",
      phone: "+53 5555 6611",
      notes: "Registrado para futuras ventas mayoristas.",
      createdAt: daysAgo(5),
    },
  });

  const suppliers = {};
  suppliers.estrella = await prisma.supplier.create({
    data: {
      name: "Distribuidora La Estrella",
      contact: "Luis Fernández",
      phone: "+53 5555 1201",
      notes: "Entrega los martes. Pago a 15 días.",
      createdAt: daysAgo(210),
    },
  });
  suppliers.caribe = await prisma.supplier.create({
    data: {
      name: "Importadora Caribe",
      contact: "Elena Rojas",
      phone: "+53 5555 3402",
      notes: "Productos importados en USD.",
      createdAt: daysAgo(200),
    },
  });
  suppliers.agro = await prisma.supplier.create({
    data: {
      name: "AgroSur",
      contact: "Pedro Santana",
      phone: "+53 5555 8877",
      notes: "Alimentos y bebidas nacionales.",
      createdAt: daysAgo(190),
    },
  });
  suppliers.lacteos = await prisma.supplier.create({
    data: {
      name: "Lácteos del Valle",
      contact: "Rosa Méndez",
      phone: "+53 5555 9933",
      notes: "Queso y lácteos frescos. Entrega jueves.",
      createdAt: daysAgo(120),
    },
  });

  /* -------------------------------- Turnos --------------------------------- */

  const shifts = {};
  shifts.active = await prisma.workShift.create({
    data: {
      employeeId: employees.yordan.id,
      startAt: new Date(NOW.getTime() - 3 * 60 * 60 * 1000),
      endAt: new Date(NOW.getTime() + 6 * 60 * 60 * 1000),
      status: "ACTIVE",
      notes: "Turno de apertura y atención al público.",
    },
  });
  await prisma.workShift.create({
    data: {
      employeeId: employees.maria.id,
      startAt: new Date(NOW.getTime() + 5 * 60 * 60 * 1000),
      endAt: new Date(NOW.getTime() + 12 * 60 * 60 * 1000),
      status: "SCHEDULED",
      notes: "Turno de cierre.",
    },
  });
  await prisma.workShift.create({
    data: {
      employeeId: employees.dayana.id,
      startAt: new Date(NOW.getTime() - 2 * 60 * 60 * 1000),
      endAt: new Date(NOW.getTime() + 5 * 60 * 60 * 1000),
      status: "ACTIVE",
      notes: "Producción de masas y salsas.",
    },
  });
  await prisma.workShift.create({
    data: {
      employeeId: employees.carlos.id,
      startAt: daysAhead(1, 9),
      endAt: daysAhead(1, 15),
      status: "SCHEDULED",
      notes: "Reposición del piso de venta.",
    },
  });
  await prisma.workShift.create({
    data: {
      employeeId: employees.luis.id,
      startAt: daysAhead(2, 9),
      endAt: daysAhead(2, 13),
      status: "SCHEDULED",
      notes: "Revisión de compras y finanzas.",
    },
  });

  for (let week = 1; week <= 10; week += 1) {
    const start = daysAgo(week * 7 + 1, 9);
    const end = daysAgo(week * 7 + 1, 17);
    await prisma.workShift.create({
      data: {
        employeeId: week % 2 === 0 ? employees.yordan.id : employees.maria.id,
        startAt: start,
        endAt: end,
        status: week === 4 ? "ABSENT" : "COMPLETED",
        notes: week === 4 ? "No se presentó al turno." : "Turno completado.",
      },
    });
    await prisma.workShift.create({
      data: {
        employeeId: week % 3 === 0 ? employees.dayana.id : employees.carlos.id,
        startAt: new Date(start.getTime() + 2 * 60 * 60 * 1000),
        endAt: new Date(end.getTime() + 2 * 60 * 60 * 1000),
        status: "COMPLETED",
        notes: "Apoyo en almacén y producción.",
      },
    });
  }

  /* --------------------------------- Caja ---------------------------------- */

  const sessions = {};
  sessions.s180 = await prisma.cashSession.create({
    data: {
      openedAt: daysAgo(180, 8),
      closedAt: daysAgo(180, 18),
      openingCUP: 1000,
      openingUSD: 35,
      notes: "Primer cierre del período de demostración.",
      employeeId: employees.yordan.id,
      createdAt: daysAgo(180, 8),
    },
  });
  sessions.s150 = await prisma.cashSession.create({
    data: {
      openedAt: daysAgo(150, 8),
      closedAt: daysAgo(150, 18),
      openingCUP: 800,
      openingUSD: 30,
      countedCUP: 2600,
      countedUSD: 110,
      notes: "Cierre de jornada.",
      employeeId: employees.yordan.id,
      createdAt: daysAgo(150, 8),
    },
  });
  sessions.s120 = await prisma.cashSession.create({
    data: {
      openedAt: daysAgo(120, 8),
      closedAt: daysAgo(120, 18),
      openingCUP: 1200,
      openingUSD: 40,
      countedCUP: 3900,
      countedUSD: 160,
      notes: "Jornada con ventas al por mayor.",
      employeeId: employees.maria.id,
      createdAt: daysAgo(120, 8),
    },
  });
  sessions.s90 = await prisma.cashSession.create({
    data: {
      openedAt: daysAgo(90, 8),
      closedAt: daysAgo(90, 18),
      openingCUP: 900,
      openingUSD: 20,
      countedCUP: 3100,
      countedUSD: 90,
      employeeId: employees.yordan.id,
      createdAt: daysAgo(90, 8),
    },
  });
  sessions.s60 = await prisma.cashSession.create({
    data: {
      openedAt: daysAgo(60, 8),
      closedAt: daysAgo(60, 18),
      openingCUP: 1500,
      openingUSD: 50,
      countedCUP: 4200,
      countedUSD: 180,
      notes: "Turno largo con reposición.",
      employeeId: employees.maria.id,
      createdAt: daysAgo(60, 8),
    },
  });
  sessions.s45 = await prisma.cashSession.create({
    data: {
      openedAt: daysAgo(45, 8),
      autoCloseAt: daysAgo(45, 18),
      closedAt: daysAgo(45, 18),
      autoClosed: true,
      openingCUP: 1000,
      openingUSD: 25,
      countedCUP: 1000,
      countedUSD: 25,
      notes: "Cierre automático del sistema.",
      employeeId: employees.carlos.id,
      createdAt: daysAgo(45, 8),
    },
  });
  sessions.s30 = await prisma.cashSession.create({
    data: {
      openedAt: daysAgo(30, 8),
      closedAt: daysAgo(30, 18),
      openingCUP: 1000,
      openingUSD: 30,
      countedCUP: 2800,
      countedUSD: 110,
      employeeId: employees.yordan.id,
      createdAt: daysAgo(30, 8),
    },
  });
  sessions.s7 = await prisma.cashSession.create({
    data: {
      openedAt: daysAgo(7, 8),
      closedAt: daysAgo(7, 18),
      openingCUP: 1600,
      openingUSD: 60,
      countedCUP: 3600,
      countedUSD: 150,
      notes: "Fin de semana con alta demanda.",
      employeeId: employees.maria.id,
      createdAt: daysAgo(7, 8),
    },
  });
  sessions.current = await prisma.cashSession.create({
    data: {
      openedAt: new Date(NOW.getTime() - 3 * 60 * 60 * 1000),
      openingCUP: 1800,
      openingUSD: 70,
      notes: "Turno del día en curso.",
      employeeId: employees.yordan.id,
      workShiftId: shifts.active.id,
      autoCloseAt: new Date(NOW.getTime() + 9 * 60 * 60 * 1000),
    },
  });

  function sessionFor(days) {
    if (days >= 180) return sessions.s180;
    if (days >= 150) return sessions.s150;
    if (days >= 120) return sessions.s120;
    if (days >= 90) return sessions.s90;
    if (days >= 60) return sessions.s60;
    if (days >= 45) return sessions.s45;
    if (days >= 30) return sessions.s30;
    if (days >= 7) return sessions.s7;
    return sessions.current;
  }

  /* -------------------------------- Compras -------------------------------- */

  async function purchase({
    days,
    supplier,
    currency,
    method,
    lines,
    notes,
    attachment,
    attachmentName,
  }) {
    const date = daysAgo(days, 9);
    const items = lines.map(([key, quantity, unitPrice]) => {
      const product = products[key];
      return {
        key,
        quantity,
        unitPrice: unitPrice ?? product.costPrice,
        unitCost: unitPrice ?? product.costPrice,
      };
    });
    const total = totalOf(items);
    const session = sessionFor(days);
    const movement = await prisma.movement.create({
      data: {
        type: "PURCHASE",
        status: "COMPLETED",
        date,
        createdAt: date,
        currency,
        paymentMethod: method,
        paidAmount: total,
        supplierId: suppliers[supplier].id,
        warehouseId: main.id,
        employeeId: employees.carlos.id,
        cashSessionId: method === "CASH" ? session.id : null,
        notes,
        attachment: attachment ?? null,
        attachmentName: attachmentName ?? null,
        items: {
          create: items.map((item) => ({
            productId: products[item.key].id,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unitCost: item.unitCost,
          })),
        },
      },
    });
    for (const item of items) {
      addStock(item.key, main, item.quantity, {
        type: "ENTRY",
        referenceType: "MOVEMENT",
        referenceId: movement.id,
        notes,
        date,
        employeeId: employees.carlos.id,
      });
    }
    return movement;
  }

  const receiptSvg =
    "data:image/svg+xml;base64," +
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="420"><rect width="100%" height="100%" fill="#fbf8f1"/><rect x="18" y="18" width="284" height="384" rx="18" fill="#ffffff" stroke="#d9d0bd"/><text x="40" y="70" font-family="Arial" font-size="20" font-weight="bold" fill="#2c3a34">AGROSUR</text><text x="40" y="100" font-family="Arial" font-size="12" fill="#6b7280">Factura de compra</text><line x1="40" y1="120" x2="280" y2="120" stroke="#e5e7eb"/><text x="40" y="160" font-family="Arial" font-size="12" fill="#374151">Harina de trigo ...... 40 kg</text><text x="40" y="185" font-family="Arial" font-size="12" fill="#374151">Tomate fresco ....... 30 kg</text><text x="40" y="210" font-family="Arial" font-size="12" fill="#374151">Queso mozzarella .... 20 kg</text><line x1="40" y1="245" x2="280" y2="245" stroke="#e5e7eb"/><text x="40" y="285" font-family="Arial" font-size="16" font-weight="bold" fill="#2c3a34">Total: 16 200 CUP</text><text x="40" y="330" font-family="Arial" font-size="11" fill="#6b7280">Gracias por su compra</text></svg>`,
      "utf8"
    ).toString("base64");

  await purchase({
    days: 185,
    supplier: "estrella",
    currency: "CUP",
    method: "CASH",
    notes: "Reposición mensual de alimentos secos",
    lines: [
      ["arroz", 60, 120],
      ["azucar", 40, 140],
      ["cafe", 20, 380],
      ["harina", 80, 90],
      ["levadura", 60, 40],
    ],
  });
  await purchase({
    days: 150,
    supplier: "caribe",
    currency: "USD",
    method: "TRANSFER",
    notes: "Importación de bebidas y lácteos",
    lines: [
      ["cerveza", 96, 0.35],
      ["galletas", 48, 0.6],
      ["leche", 24, 1.2],
      ["atun", 30, 1.1],
    ],
  });
  await purchase({
    days: 115,
    supplier: "agro",
    currency: "CUP",
    method: "CASH",
    notes: "Compra de aseo y bebidas nacionales",
    lines: [
      ["aceite", 40, 280],
      ["refresco", 60, 45],
      ["agua", 60, 70],
      ["jabon", 30, 35],
      ["detergente", 15, 180],
    ],
  });
  await purchase({
    days: 80,
    supplier: "estrella",
    currency: "CUP",
    method: "TRANSFER",
    notes: "Insumos para producción del trimestre",
    lines: [
      ["harina", 100, 90],
      ["levadura", 60, 40],
      ["queso", 40, 350],
      ["tomate", 80, 60],
      ["cebolla", 50, 45],
      ["ajo", 40, 80],
    ],
  });
  await purchase({
    days: 50,
    supplier: "caribe",
    currency: "USD",
    method: "CASH",
    notes: "Reposición de importados",
    lines: [
      ["cerveza", 48, 0.35],
      ["galletas", 36, 0.6],
      ["leche", 12, 1.2],
      ["atun", 20, 1.1],
    ],
  });
  await purchase({
    days: 20,
    supplier: "agro",
    currency: "CUP",
    method: "CASH",
    notes: "Compra semanal de alimentos",
    lines: [
      ["arroz", 40, 120],
      ["azucar", 30, 140],
      ["aceite", 20, 280],
      ["refresco", 30, 45],
      ["agua", 40, 70],
    ],
  });
  await purchase({
    days: 7,
    supplier: "estrella",
    currency: "CUP",
    method: "TRANSFER",
    notes: "Reposición de cocina",
    lines: [
      ["harina", 40, 90],
      ["tomate", 30, 60],
      ["queso", 20, 350],
      ["jamon", 20, 220],
      ["mostaza", 10, 180],
    ],
    attachment: receiptSvg,
    attachmentName: "factura-agrosur.svg",
  });

  /* ------------------------------ Elaboración ------------------------------ */

  await produce("masa", 40, 150, production, employees.dayana.id);
  transferStock("masa", production, store, 20, {
    date: daysAgo(149, 10),
    notes: "Masa lista para venta en el IPV",
  });
  await produce("salsa", 40, 150, production, employees.dayana.id);
  transferStock("salsa", production, store, 20, {
    date: daysAgo(149, 10),
    notes: "Salsa lista para venta en el IPV",
  });
  await produce("pan", 20, 120, production, employees.dayana.id);
  transferStock("pan", production, store, 15, {
    date: daysAgo(119, 10),
    notes: "Pan listo para venta en el IPV",
  });
  await produce("pizza", 30, 90, production, employees.dayana.id);
  transferStock("pizza", production, store, 25, {
    date: daysAgo(89, 10),
    notes: "Pizzas listas para venta en el IPV",
  });
  await produce("sandwich", 15, 60, production, employees.dayana.id);
  transferStock("sandwich", production, store, 10, {
    date: daysAgo(59, 10),
    notes: "Sándwiches listos para venta en el IPV",
  });
  await produce("pizza", 10, 15, production, employees.dayana.id);
  transferStock("pizza", production, store, 8, {
    date: daysAgo(14, 10),
    notes: "Lote fresco de pizzas",
  });

  /* --------------------------------- Ventas -------------------------------- */

  async function sale({
    days,
    hour = 11,
    currency,
    method = "CASH",
    mixedCashPercent,
    mixedTransferPercent,
    dualUsd,
    status = "COMPLETED",
    customer,
    employee = employees.yordan,
    paidAmount,
    dueDays,
    notes,
    lines,
  }) {
    const date = daysAgo(days, hour);
    const items = lines.map(([key, quantity, unitPrice]) => {
      const product = products[key];
      return {
        key,
        quantity,
        unitPrice: unitPrice ?? product.salePrice,
        unitCost: product.costPrice,
      };
    });
    const total = totalOf(items);
    let paid = total;
    if (method === "CREDIT" || status === "OPEN") {
      paid = paidAmount ?? 0;
    }
    if (status === "CANCELLED") paid = 0;
    const session = sessionFor(days);
    const effectiveMethod = status === "OPEN" ? "CREDIT" : method;

    const movement = await prisma.movement.create({
      data: {
        type: "SALE",
        status,
        date,
        createdAt: date,
        dueDate:
          dueDays === undefined
            ? null
            : new Date(date.getTime() + dueDays * DAY),
        notes,
        currency,
        paymentMethod: effectiveMethod,
        paidAmount: round2(paid),
        customerId: customer ? customers[customer].id : null,
        employeeId: employee.id,
        warehouseId: store.id,
        cashSessionId: session.id,
        items: {
          create: items.map((item) => ({
            productId: products[item.key].id,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unitCost: item.unitCost,
          })),
        },
      },
    });

    if (status !== "CANCELLED") {
      const payment = {
        movementId: movement.id,
        method: effectiveMethod,
        currency,
        amount: round2(total),
      };
      if (effectiveMethod === "MIXED") {
        const cashPercent = mixedCashPercent ?? 50;
        const transferPercent = mixedTransferPercent ?? 100 - cashPercent;
        const cashAmount = round2((total * cashPercent) / 100);
        payment.cashAmount = cashAmount;
        payment.transferAmount = round2(total - cashAmount);
        payment.cashPercent = cashPercent;
        payment.transferPercent = transferPercent;
      } else if (effectiveMethod === "DUAL") {
        const usdAmount = round2(dualUsd ?? 0);
        payment.usdAmount = usdAmount;
        payment.exchangeRate = Number(account.usdToCupRate);
        payment.cupAmount = round2(
          Math.max(0, total - usdAmount * Number(account.usdToCupRate))
        );
      }
      await prisma.movementPayment.create({ data: payment });
    }

    if (status !== "CANCELLED") {
      for (const item of items) {
        consumeStock(item.key, store, item.quantity, {
          type: "SALE",
          referenceType: "MOVEMENT",
          referenceId: movement.id,
          notes: notes ?? "Venta de mostrador",
          date,
          employeeId: employee.id,
          unitCost: item.unitCost,
        });
      }
    }
    return movement;
  }

  await sale({
    days: 150,
    hour: 10,
    currency: "CUP",
    notes: "Venta de mostrador",
    employee: employees.yordan,
    lines: [
      ["arroz", 8, 150],
      ["azucar", 5, 180],
      ["aceite", 3, 350],
      ["cafe", 2, 480],
    ],
  });
  await sale({
    days: 135,
    hour: 12,
    currency: "CUP",
    method: "TRANSFER",
    employee: employees.maria,
    lines: [
      ["refresco", 6, 60],
      ["agua", 4, 100],
      ["jabon", 3, 50],
    ],
  });
  await sale({
    days: 120,
    hour: 11,
    currency: "CUP",
    employee: employees.yordan,
    lines: [
      ["arroz", 12, 150],
      ["azucar", 8, 180],
      ["jabon", 5, 50],
    ],
  });
  await sale({
    days: 105,
    hour: 16,
    currency: "CUP",
    method: "TRANSFER",
    employee: employees.maria,
    lines: [
      ["aceite", 6, 350],
      ["cafe", 3, 480],
      ["detergente", 2, 240],
    ],
  });
  await sale({
    days: 100,
    hour: 9,
    currency: "CUP",
    method: "CREDIT",
    customer: "jose",
    paidAmount: 1000,
    dueDays: 15,
    notes: "Compra mayorista fiada. Cuenta vencida.",
    employee: employees.yordan,
    lines: [
      ["arroz", 20, 150],
      ["azucar", 10, 180],
    ],
  });
  await sale({
    days: 90,
    hour: 13,
    currency: "CUP",
    notes: "Almuerzo y bebidas",
    employee: employees.yordan,
    lines: [
      ["pizza", 4, 900],
      ["masa", 2, 220],
      ["salsa", 2, 180],
      ["refresco", 4, 60],
      ["agua", 3, 100],
    ],
  });
  await sale({
    days: 75,
    hour: 10,
    currency: "CUP",
    method: "CREDIT",
    customer: "ana",
    paidAmount: 1000,
    dueDays: 20,
    notes: "Compra de la semana fiada",
    employee: employees.yordan,
    lines: [
      ["arroz", 10, 150],
      ["azucar", 6, 180],
      ["refresco", 5, 60],
      ["jabon", 4, 50],
    ],
  });
  await sale({
    days: 60,
    hour: 12,
    currency: "CUP",
    method: "TRANSFER",
    employee: employees.maria,
    lines: [
      ["pizza", 6, 900],
      ["sandwich", 1, 650],
      ["pan", 2, 160],
      ["agua", 5, 100],
    ],
  });
  await sale({
    days: 45,
    hour: 9,
    currency: "CUP",
    notes: "Compra para cafetería",
    employee: employees.yordan,
    lines: [
      ["aceite", 5, 350],
      ["arroz", 8, 150],
      ["azucar", 10, 180],
    ],
  });
  await sale({
    days: 40,
    hour: 11,
    currency: "CUP",
    method: "CREDIT",
    customer: "maria",
    paidAmount: 450,
    dueDays: 15,
    notes: "Fiado con abono inicial",
    employee: employees.maria,
    lines: [
      ["arroz", 5, 150],
      ["aceite", 2, 350],
    ],
  });
  await sale({
    days: 30,
    hour: 13,
    currency: "CUP",
    employee: employees.maria,
    lines: [
      ["pizza", 5, 900],
      ["sandwich", 2, 650],
      ["masa", 3, 220],
      ["salsa", 3, 180],
      ["refresco", 3, 60],
    ],
  });
  await sale({
    days: 21,
    hour: 11,
    currency: "CUP",
    method: "TRANSFER",
    employee: employees.yordan,
    lines: [
      ["arroz", 6, 150],
      ["cafe", 4, 480],
      ["jabon", 3, 50],
    ],
  });
  await sale({
    days: 14,
    hour: 17,
    currency: "CUP",
    method: "MIXED",
    mixedCashPercent: 35,
    mixedTransferPercent: 65,
    notes: "Pedido mixto: 35% efectivo y 65% transferencia",
    employee: employees.maria,
    lines: [
      ["pizza", 3, 900],
      ["sandwich", 2, 650],
      ["pan", 2, 160],
      ["agua", 4, 100],
    ],
  });
  await sale({
    days: 7,
    hour: 10,
    currency: "CUP",
    method: "DUAL",
    dualUsd: 3,
    notes: "Pago en doble moneda: 3 USD al toque y resto en CUP",
    employee: employees.yordan,
    lines: [
      ["arroz", 4, 150],
      ["aceite", 3, 350],
      ["azucar", 4, 180],
      ["detergente", 2, 240],
    ],
  });
  await sale({
    days: 3,
    hour: 15,
    currency: "CUP",
    method: "TRANSFER",
    employee: employees.maria,
    lines: [
      ["refresco", 2, 60],
      ["agua", 2, 100],
      ["jabon", 2, 50],
      ["cafe", 2, 480],
    ],
  });
  await sale({
    days: 1,
    hour: 12,
    currency: "CUP",
    employee: employees.yordan,
    lines: [
      ["pizza", 2, 900],
      ["sandwich", 1, 650],
      ["masa", 2, 220],
      ["salsa", 2, 180],
    ],
  });
  await sale({
    days: 0,
    hour: 9,
    currency: "CUP",
    employee: employees.yordan,
    notes: "Venta de la mañana",
    lines: [
      ["arroz", 2, 150],
      ["aceite", 1, 350],
      ["agua", 3, 100],
      ["refresco", 1, 60],
    ],
  });
  await sale({
    days: 0,
    hour: 11,
    currency: "CUP",
    method: "TRANSFER",
    employee: employees.maria,
    notes: "Pedido para llevar",
    lines: [
      ["pizza", 2, 900],
      ["sandwich", 2, 650],
      ["pan", 1, 160],
    ],
  });
  await sale({
    days: 0,
    hour: 12,
    currency: "CUP",
    status: "OPEN",
    customer: "carlos",
    paidAmount: 0,
    dueDays: 7,
    notes: "Orden abierta: pasa a pagar el viernes",
    employee: employees.yordan,
    lines: [
      ["arroz", 3, 150],
      ["azucar", 2, 180],
    ],
  });
  await sale({
    days: 0,
    hour: 13,
    currency: "CUP",
    status: "CANCELLED",
    notes: "Venta anulada por error de cobro",
    employee: employees.maria,
    lines: [["arroz", 1, 150]],
  });

  await sale({
    days: 145,
    hour: 11,
    currency: "USD",
    employee: employees.yordan,
    lines: [
      ["cerveza", 12, 0.5],
      ["galletas", 6, 0.9],
    ],
  });
  await sale({
    days: 110,
    hour: 16,
    currency: "USD",
    method: "TRANSFER",
    employee: employees.maria,
    lines: [
      ["cerveza", 18, 0.5],
      ["leche", 2, 1.75],
      ["galletas", 8, 0.9],
    ],
  });
  await sale({
    days: 85,
    hour: 12,
    currency: "USD",
    employee: employees.yordan,
    lines: [
      ["cerveza", 10, 0.5],
      ["atun", 4, 1.6],
    ],
  });
  await sale({
    days: 55,
    hour: 17,
    currency: "USD",
    method: "TRANSFER",
    employee: employees.maria,
    lines: [
      ["cerveza", 12, 0.5],
      ["leche", 3, 1.75],
      ["galletas", 6, 0.9],
    ],
  });
  await sale({
    days: 28,
    hour: 10,
    currency: "USD",
    method: "CREDIT",
    customer: "carlos",
    paidAmount: 4,
    dueDays: 10,
    notes: "Fiado en divisa",
    employee: employees.yordan,
    lines: [
      ["cerveza", 8, 0.5],
      ["atun", 4, 1.6],
      ["galletas", 5, 0.9],
    ],
  });
  await sale({
    days: 10,
    hour: 14,
    currency: "USD",
    employee: employees.yordan,
    lines: [
      ["cerveza", 6, 0.5],
      ["leche", 2, 1.75],
      ["galletas", 3, 0.9],
    ],
  });
  await sale({
    days: 0,
    hour: 10,
    currency: "USD",
    method: "TRANSFER",
    employee: employees.maria,
    lines: [
      ["cerveza", 4, 0.5],
      ["galletas", 2, 0.9],
      ["atun", 2, 1.6],
    ],
  });
  await sale({
    days: 0,
    hour: 12,
    currency: "USD",
    status: "OPEN",
    customer: "ana",
    paidAmount: 1,
    dueDays: 10,
    notes: "Venta abierta en USD",
    employee: employees.maria,
    lines: [["cerveza", 6, 0.5]],
  });

  /* ------------------------------- Pérdidas -------------------------------- */

  async function loss({ days, warehouse, lines, notes, employee = employees.carlos }) {
    const date = daysAgo(days, 17);
    const items = lines.map(([key, quantity]) => ({
      key,
      quantity,
      unitPrice: products[key].costPrice,
    }));
    const movement = await prisma.movement.create({
      data: {
        type: "LOSS",
        status: "COMPLETED",
        date,
        createdAt: date,
        currency: products[items[0].key].currency,
        paymentMethod: "CASH",
        paidAmount: 0,
        warehouseId: warehouse.id,
        employeeId: employee.id,
        notes,
        items: {
          create: items.map((item) => ({
            productId: products[item.key].id,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unitCost: item.unitPrice,
          })),
        },
      },
    });
    for (const item of items) {
      consumeStock(item.key, warehouse, item.quantity, {
        type: "LOSS",
        referenceType: "MOVEMENT",
        referenceId: movement.id,
        notes,
        date,
        employeeId: employee.id,
        unitCost: item.unitPrice,
      });
    }
    return movement;
  }

  await loss({
    days: 9,
    warehouse: back,
    notes: "Rotura · se cayó una caja de refrescos",
    lines: [["refresco", 3]],
  });
  await loss({
    days: 3,
    warehouse: kitchen,
    notes: "Producto vencido · tomate en mal estado",
    lines: [["tomate", 5]],
    employee: employees.dayana,
  });
  await loss({
    days: 2,
    warehouse: back,
    notes: "Producto vencido · lote de leche pasó de fecha",
    lines: [["leche", 2]],
  });
  await loss({
    days: 5,
    warehouse: production,
    notes: "Masa caída al piso durante la producción",
    lines: [["masa", 2]],
    employee: employees.dayana,
  });

  // Ajuste por conteo físico y devolución de cliente.
  addStock("arroz", main, 2, {
    type: "ADJUSTMENT",
    notes: "Ajuste por conteo físico: sobrante de 2 paquetes",
    date: daysAgo(4, 18),
    employeeId: employees.carlos.id,
  });
  addStock("jabon", store, 1, {
    type: "RETURN",
    notes: "Devolución de cliente: jabón sin abrir",
    date: daysAgo(2, 16),
    employeeId: employees.yordan.id,
  });

  /* ------------------------------- Cobros ---------------------------------- */

  const payments = [
    {
      customer: "ana",
      amount: 600,
      currency: "CUP",
      method: "CASH",
      days: 50,
      notes: "Abono de fiado",
    },
    {
      customer: "ana",
      amount: 800,
      currency: "CUP",
      method: "TRANSFER",
      days: 20,
      notes: "Segundo abono por transferencia",
    },
    {
      customer: "carlos",
      amount: 200,
      currency: "CUP",
      method: "CASH",
      days: 30,
      notes: "Abono semanal",
    },
    {
      customer: "carlos",
      amount: 2,
      currency: "USD",
      method: "CASH",
      days: 15,
      notes: "Abono en divisa",
    },
    {
      customer: "maria",
      amount: 300,
      currency: "CUP",
      method: "CASH",
      days: 35,
      notes: "Abono parcial",
    },
    {
      customer: "jose",
      amount: 500,
      currency: "CUP",
      method: "CASH",
      days: 40,
      notes: "Abono de cuenta vencida",
    },
    {
      customer: "jose",
      amount: 500,
      currency: "CUP",
      method: "CASH",
      days: 10,
      notes: "Abono de cuenta vencida",
    },
  ];

  for (const payment of payments) {
    const date = daysAgo(payment.days, 12);
    const session = sessionFor(payment.days);
    await prisma.customerPayment.create({
      data: {
        customerId: customers[payment.customer].id,
        amount: payment.amount,
        currency: payment.currency,
        method: payment.method,
        date,
        createdAt: date,
        notes: payment.notes,
        cashSessionId: payment.method === "CASH" ? session.id : null,
      },
    });
  }

  /* -------------------------------- Gastos --------------------------------- */

  async function expense({
    category,
    description,
    amount,
    currency = "CUP",
    method = "CASH",
    days,
    employee,
  }) {
    const date = daysAgo(days, 15);
    const session = sessionFor(days);
    return prisma.expense.create({
      data: {
        category,
        description,
        amount,
        currency,
        method,
        date,
        createdAt: date,
        employeeId: employee?.id ?? null,
        cashSessionId: method === "CASH" ? session.id : null,
      },
    });
  }

  const fixedExpenses = [
    { category: "Alquiler", description: "Alquiler del local", amount: 3500, days: 180 },
    { category: "Alquiler", description: "Alquiler del local", amount: 3500, days: 150 },
    { category: "Alquiler", description: "Alquiler del local", amount: 3500, days: 120 },
    { category: "Alquiler", description: "Alquiler del local", amount: 3500, days: 90 },
    { category: "Alquiler", description: "Alquiler del local", amount: 3500, days: 60 },
    { category: "Alquiler", description: "Alquiler del local", amount: 3500, days: 30 },
    { category: "Alquiler", description: "Alquiler del local", amount: 3500, days: 1 },
    { category: "Electricidad", description: "Factura eléctrica", amount: 450, days: 160 },
    { category: "Electricidad", description: "Factura eléctrica", amount: 520, days: 130 },
    { category: "Electricidad", description: "Factura eléctrica", amount: 480, days: 100 },
    { category: "Electricidad", description: "Factura eléctrica", amount: 610, days: 70 },
    { category: "Electricidad", description: "Factura eléctrica", amount: 590, days: 40 },
    { category: "Electricidad", description: "Factura eléctrica", amount: 640, days: 10 },
    { category: "Agua", description: "Servicio de agua", amount: 120, days: 155 },
    { category: "Agua", description: "Servicio de agua", amount: 120, days: 125 },
    { category: "Agua", description: "Servicio de agua", amount: 135, days: 95 },
    { category: "Agua", description: "Servicio de agua", amount: 135, days: 65 },
    { category: "Agua", description: "Servicio de agua", amount: 150, days: 35 },
    { category: "Agua", description: "Servicio de agua", amount: 150, days: 5 },
    { category: "Internet", description: "Plan de datos del negocio", amount: 1200, days: 150 },
    { category: "Internet", description: "Plan de datos del negocio", amount: 1200, days: 120 },
    { category: "Internet", description: "Plan de datos del negocio", amount: 1200, days: 90 },
    { category: "Internet", description: "Plan de datos del negocio", amount: 1400, days: 60 },
    { category: "Internet", description: "Plan de datos del negocio", amount: 1400, days: 30 },
    { category: "Internet", description: "Plan de datos del negocio", amount: 1400, days: 1 },
    {
      category: "Transporte",
      description: "Flete de mercancía importada",
      amount: 0.8,
      currency: "USD",
      days: 145,
    },
    {
      category: "Transporte",
      description: "Flete de mercancía importada",
      amount: 1.2,
      currency: "USD",
      days: 110,
    },
    {
      category: "Transporte",
      description: "Flete de mercancía importada",
      amount: 1,
      currency: "USD",
      days: 75,
    },
    {
      category: "Transporte",
      description: "Flete de mercancía importada",
      amount: 0.9,
      currency: "USD",
      days: 40,
    },
    {
      category: "Transporte",
      description: "Flete de mercancía importada",
      amount: 1.1,
      currency: "USD",
      days: 10,
    },
    { category: "Mantenimiento", description: "Reparación de vitrina", amount: 850, days: 85 },
    { category: "Otros", description: "Material de limpieza y bolsas", amount: 300, days: 120 },
    { category: "Otros", description: "Material de limpieza y bolsas", amount: 320, days: 50 },
  ];

  for (const item of fixedExpenses) {
    await expense(item);
  }

  // Nómina de los últimos cuatro meses.
  const payrollEmployees = [
    employees.yordan,
    employees.maria,
    employees.carlos,
    employees.dayana,
    employees.luis,
  ];
  for (const days of [120, 90, 60, 30]) {
    for (const employee of payrollEmployees) {
      await expense({
        category: "Salarios",
        description: `Salario de ${employee.name}`,
        amount: employee.salary,
        method: employee.paymentMethod,
        days,
        employee,
      });
    }
  }

  /* ------------------------------- Impuestos ------------------------------- */

  const taxIva = await prisma.tax.create({
    data: {
      name: "IVA sobre ventas (10%)",
      amount: 0,
      currency: "CUP",
      frequency: "MONTHLY",
      dueDate: daysAhead(15),
      status: "PENDING",
      periodLabel: "Regla automática",
      notes: "Se provisiona sobre las ventas completadas en CUP.",
      autoApply: true,
      method: "PERCENT",
      base: "SALES",
      rate: 10,
      dueDay: 15,
    },
  });
  const taxPayroll = await prisma.tax.create({
    data: {
      name: "Seguridad social (5% nómina)",
      amount: 0,
      currency: "CUP",
      frequency: "MONTHLY",
      dueDate: daysAhead(20),
      status: "PENDING",
      periodLabel: "Regla automática",
      notes: "Aporte calculado sobre los salarios pagados en CUP.",
      autoApply: true,
      method: "PERCENT",
      base: "PAYROLL",
      rate: 5,
      dueDay: 20,
    },
  });
  const taxProfit = await prisma.tax.create({
    data: {
      name: "Impuesto sobre utilidades (15%)",
      amount: 0,
      currency: "CUP",
      frequency: "QUARTERLY",
      dueDate: daysAhead(25),
      status: "PENDING",
      periodLabel: "Regla automática",
      notes: "Provisión trimestral sobre la ganancia bruta.",
      autoApply: true,
      method: "PERCENT",
      base: "PROFIT",
      rate: 15,
      dueDay: 25,
    },
  });
  const taxProduct = await prisma.tax.create({
    data: {
      name: "Tasa ambiental refrescos",
      amount: 0,
      currency: "CUP",
      frequency: "MONTHLY",
      dueDate: daysAhead(10),
      status: "PENDING",
      periodLabel: "Regla automática",
      notes: "2% sobre las ventas del refresco de 355 ml.",
      autoApply: true,
      method: "PERCENT",
      base: "PRODUCT",
      rate: 2,
      dueDay: 10,
      productId: products.refresco.id,
    },
  });

  await prisma.tax.create({
    data: {
      name: "ONAT trimestral",
      amount: 1200,
      currency: "CUP",
      frequency: "QUARTERLY",
      dueDate: daysAhead(12),
      status: "PENDING",
      periodLabel: "Trimestre en curso",
      notes: "Declaración trimestral estimada.",
      method: "FIXED",
    },
  });
  await prisma.tax.create({
    data: {
      name: "Licencia comercial",
      amount: 600,
      currency: "CUP",
      frequency: "YEARLY",
      dueDate: daysAhead(4),
      status: "PENDING",
      periodLabel: "Año en curso",
      method: "FIXED",
    },
  });
  await prisma.tax.create({
    data: {
      name: "Impuesto aduanal",
      amount: 15,
      currency: "USD",
      frequency: "MONTHLY",
      dueDate: daysAhead(25),
      status: "PENDING",
      notes: "Sobre importaciones del mes.",
      method: "FIXED",
    },
  });
  await prisma.tax.create({
    data: {
      name: "Certificado sanitario",
      amount: 350,
      currency: "CUP",
      frequency: "YEARLY",
      dueDate: daysAgo(10),
      status: "PAID",
      paidAt: daysAgo(12),
      periodLabel: "Año en curso",
      method: "FIXED",
    },
  });

  async function accrue(rule, period, amount, paid) {
    return prisma.tax.create({
      data: {
        name: rule.name,
        amount,
        currency: rule.currency,
        frequency: rule.frequency,
        dueDate: new Date(period.end.getTime() + rule.dueDay * DAY),
        status: paid ? "PAID" : "PENDING",
        paidAt: paid ? new Date(period.end.getTime() + 5 * DAY) : null,
        periodLabel: period.label,
        notes: rule.notes,
        autoApply: false,
        method: rule.method,
        base: rule.base,
        rate: rule.rate,
        dueDay: rule.dueDay,
        productId: rule.productId,
        generated: true,
        sourceTaxId: rule.id,
        periodStart: period.start,
        periodEnd: period.end,
        createdAt: period.end,
      },
    });
  }

  const twoMonths = monthPeriod(2);
  const lastMonth = monthPeriod(1);
  const quarter = quarterPeriod(3);

  await accrue(taxIva, twoMonths, 2380, true);
  await accrue(taxIva, lastMonth, 2740, false);
  await accrue(taxPayroll, twoMonths, 1040, true);
  await accrue(taxPayroll, lastMonth, 1040, false);
  await accrue(taxProduct, twoMonths, 3.2, true);
  await accrue(taxProduct, lastMonth, 4.1, false);
  await accrue(taxProfit, quarter, 5680, true);

  /* --------------------- Cuadre de cierres de caja ------------------------- */

  const closingAdjustments = new Map([
    [sessions.s60.id, { CUP: -25, USD: 0 }],
    [sessions.s7.id, { CUP: 10, USD: 0 }],
  ]);

  const DENOMINATIONS = {
    CUP: [1000, 500, 200, 100, 50, 20, 10, 5, 1],
    USD: [100, 50, 20, 10, 5, 2, 1],
  };

  function greedyCounts(amount, currency) {
    let remaining = Math.max(0, round2(amount));
    const rows = [];
    for (const denomination of DENOMINATIONS[currency]) {
      if (remaining <= 0) break;
      const quantity = Math.floor((remaining + 1e-6) / denomination);
      if (quantity > 0) {
        rows.push({ currency, denomination, quantity });
        remaining = round2(remaining - quantity * denomination);
      }
    }
    return rows;
  }

  for (const session of Object.values(sessions)) {
    if (!session.closedAt) continue;
    const [sessionMovements, sessionExpenses, sessionPayments] =
      await Promise.all([
        prisma.movement.findMany({
          where: {
            cashSessionId: session.id,
            type: { in: ["SALE", "PURCHASE"] },
          },
          include: { items: true, payments: true },
        }),
        prisma.expense.findMany({ where: { cashSessionId: session.id } }),
        prisma.customerPayment.findMany({
          where: { cashSessionId: session.id },
        }),
      ]);

    const expected = {
      CUP: Number(session.openingCUP),
      USD: Number(session.openingUSD),
    };
    const addToExpected = (currency, amount) => {
      if (currency === "CUP" || currency === "USD") expected[currency] += amount;
    };
    for (const movement of sessionMovements) {
      const total = round2(
        movement.items.reduce(
          (acc, item) => acc + item.quantity * Number(item.unitPrice),
          0
        )
      );
      if (movement.type === "SALE") {
        if (movement.status === "CANCELLED") continue;
        const rows = movement.payments ?? [];
        if (rows.length > 0) {
          for (const row of rows) {
            if (row.method === "CASH") {
              addToExpected(row.currency, Number(row.amount));
            } else if (row.method === "CREDIT") {
              addToExpected(movement.currency, Number(movement.paidAmount));
            } else if (row.method === "MIXED") {
              addToExpected(row.currency, Number(row.cashAmount ?? 0));
            } else if (row.method === "DUAL") {
              addToExpected("CUP", Number(row.cupAmount ?? 0));
              addToExpected("USD", Number(row.usdAmount ?? 0));
            }
          }
        } else {
          if (movement.currency !== "CUP" && movement.currency !== "USD") {
            continue;
          }
          if (movement.paymentMethod === "TRANSFER") continue;
          if (movement.paymentMethod === "CREDIT") {
            expected[movement.currency] += Number(movement.paidAmount);
          } else {
            expected[movement.currency] +=
              Number(movement.paidAmount) || total;
          }
        }
      } else if (
        movement.type === "PURCHASE" &&
        movement.paymentMethod === "CASH"
      ) {
        addToExpected(movement.currency, -total);
      }
    }
    for (const expense of sessionExpenses) {
      if (expense.method !== "CASH") continue;
      addToExpected(expense.currency, -Number(expense.amount));
    }
    for (const payment of sessionPayments) {
      if (payment.method !== "CASH") continue;
      addToExpected(payment.currency, Number(payment.amount));
    }

    const adjustment = closingAdjustments.get(session.id) ?? {
      CUP: 0,
      USD: 0,
    };
    const denominationRows = [
      ...greedyCounts(round2(expected.CUP + adjustment.CUP), "CUP"),
      ...greedyCounts(round2(expected.USD + adjustment.USD), "USD"),
    ];
    const countedCUP = round2(
      denominationRows
        .filter((row) => row.currency === "CUP")
        .reduce((acc, row) => acc + row.denomination * row.quantity, 0)
    );
    const countedUSD = round2(
      denominationRows
        .filter((row) => row.currency === "USD")
        .reduce((acc, row) => acc + row.denomination * row.quantity, 0)
    );

    await prisma.cashSession.update({
      where: { id: session.id },
      data: { countedCUP, countedUSD },
    });
    await prisma.cashDenominationCount.createMany({
      data: denominationRows.map((row) => ({
        cashSessionId: session.id,
        ...row,
      })),
    });
  }

  /* -------------------------- Stock final y totales ------------------------ */

  const warehouseList = Object.values(warehouses);
  const stockRows = [];

  for (const def of productDefs) {
    const product = products[def.key];
    let total = 0;
    for (const warehouse of warehouseList) {
      const quantity = stock.get(stockKey(product.id, warehouse.id)) ?? 0;
      total += quantity;
      stockRows.push({
        productId: product.id,
        warehouseId: warehouse.id,
        quantity,
      });
    }
    await prisma.product.update({
      where: { id: product.id },
      data: { quantity: total },
    });
  }

  await prisma.stockLevel.createMany({ data: stockRows });

  if (stockEvents.length > 0) {
    await prisma.stockMovement.createMany({ data: stockEvents });
  }

  /* ------------------------- Resúmenes diarios (3FN) ----------------------- */

  function toDayKey(date) {
    return new Date(date.getTime() - BUSINESS_UTC_OFFSET_HOURS * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
  }

  const totalOfMovement = (movement) =>
    round2(
      movement.items.reduce(
        (acc, item) => acc + item.quantity * Number(item.unitPrice),
        0
      )
    );

  const [allSales, allPurchases, allExpenses, allCollections, closedSessions] =
    await Promise.all([
      prisma.movement.findMany({
        where: { type: "SALE", status: { not: "CANCELLED" } },
        include: { items: true, payments: true },
      }),
      prisma.movement.findMany({
        where: { type: "PURCHASE" },
        include: { items: true },
      }),
      prisma.expense.findMany(),
      prisma.customerPayment.findMany(),
      prisma.cashSession.findMany({ where: { closedAt: { not: null } } }),
    ]);

  const summaryDays = new Set();
  for (const row of allSales) summaryDays.add(toDayKey(row.date));
  for (const row of allPurchases) summaryDays.add(toDayKey(row.date));
  for (const row of allExpenses) summaryDays.add(toDayKey(row.date));
  for (const row of allCollections) summaryDays.add(toDayKey(row.date));
  for (const row of closedSessions) summaryDays.add(toDayKey(row.closedAt));

  for (const dateKey of [...summaryDays].sort()) {
    const daySales = allSales.filter((row) => toDayKey(row.date) === dateKey);
    const dayPurchases = allPurchases.filter(
      (row) => toDayKey(row.date) === dateKey
    );
    const dayExpenses = allExpenses.filter(
      (row) => toDayKey(row.date) === dateKey
    );
    const dayCollections = allCollections.filter(
      (row) => toDayKey(row.date) === dateKey
    );
    const daySessions = closedSessions.filter(
      (row) => toDayKey(row.closedAt) === dateKey
    );

    const lines = new Map();
    const addLine = (kind, method, currency, amount) => {
      if (currency !== "CUP" && currency !== "USD") return;
      if (!Number.isFinite(amount) || Math.abs(amount) < 0.0001) return;
      const key = `${kind}|${method}|${currency}`;
      const current = lines.get(key) ?? { kind, method, currency, amount: 0 };
      current.amount += amount;
      lines.set(key, current);
    };
    const addCurrency = (target, currency, amount) => {
      if (currency === "CUP" || currency === "USD") target[currency] += amount;
    };

    const salesTotal = { CUP: 0, USD: 0 };
    const purchasesTotal = { CUP: 0, USD: 0 };
    const expensesTotal = { CUP: 0, USD: 0 };
    const collectionsTotal = { CUP: 0, USD: 0 };

    for (const sale of daySales) {
      const total = totalOfMovement(sale);
      addCurrency(salesTotal, sale.currency, total);
      if (sale.payments.length > 0) {
        for (const row of sale.payments) {
          if (row.method === "MIXED") {
            if (row.cashAmount != null || row.transferAmount != null) {
              addLine("SALE", "CASH", sale.currency, Number(row.cashAmount ?? 0));
              addLine(
                "SALE",
                "TRANSFER",
                sale.currency,
                Number(row.transferAmount ?? 0)
              );
            } else {
              addLine("SALE", row.method, sale.currency, Number(row.amount));
            }
          } else if (row.method === "DUAL") {
            if (row.usdAmount != null || row.cupAmount != null) {
              addLine("SALE", "CASH", "CUP", Number(row.cupAmount ?? 0));
              addLine("SALE", "CASH", "USD", Number(row.usdAmount ?? 0));
            } else {
              addLine("SALE", row.method, sale.currency, Number(row.amount));
            }
          } else {
            addLine("SALE", row.method, sale.currency, Number(row.amount));
          }
        }
      } else {
        addLine("SALE", sale.paymentMethod, sale.currency, total);
      }
    }
    for (const purchase of dayPurchases) {
      const total = totalOfMovement(purchase);
      addCurrency(purchasesTotal, purchase.currency, total);
      addLine("PURCHASE", purchase.paymentMethod, purchase.currency, total);
    }
    for (const expense of dayExpenses) {
      addCurrency(expensesTotal, expense.currency, Number(expense.amount));
      addLine("EXPENSE", expense.method, expense.currency, Number(expense.amount));
    }
    for (const payment of dayCollections) {
      addCurrency(collectionsTotal, payment.currency, Number(payment.amount));
      addLine("COLLECTION", payment.method, payment.currency, Number(payment.amount));
    }

    let countedCUP = 0;
    let countedUSD = 0;
    let differenceCUP = 0;
    let differenceUSD = 0;

    for (const session of daySessions) {
      const expected = {
        CUP: Number(session.openingCUP),
        USD: Number(session.openingUSD),
      };
      for (const sale of allSales.filter(
        (row) => row.cashSessionId === session.id
      )) {
        const rows = sale.payments ?? [];
        if (rows.length > 0) {
          for (const row of rows) {
            if (row.method === "CASH") {
              addCurrency(expected, row.currency, Number(row.amount));
            } else if (row.method === "CREDIT") {
              addCurrency(expected, sale.currency, Number(sale.paidAmount));
            } else if (row.method === "MIXED") {
              addCurrency(expected, row.currency, Number(row.cashAmount ?? 0));
            } else if (row.method === "DUAL") {
              addCurrency(expected, "CUP", Number(row.cupAmount ?? 0));
              addCurrency(expected, "USD", Number(row.usdAmount ?? 0));
            }
          }
        } else if (sale.paymentMethod === "CREDIT") {
          addCurrency(expected, sale.currency, Number(sale.paidAmount));
        } else if (sale.paymentMethod !== "TRANSFER") {
          addCurrency(
            expected,
            sale.currency,
            Number(sale.paidAmount) || totalOfMovement(sale)
          );
        }
      }
      for (const purchase of allPurchases.filter(
        (row) => row.cashSessionId === session.id
      )) {
        if (purchase.paymentMethod === "CASH") {
          addCurrency(
            expected,
            purchase.currency,
            -totalOfMovement(purchase)
          );
        }
      }
      for (const expense of allExpenses.filter(
        (row) => row.cashSessionId === session.id
      )) {
        if (expense.method === "CASH") {
          addCurrency(expected, expense.currency, -Number(expense.amount));
        }
      }
      for (const payment of allCollections.filter(
        (row) => row.cashSessionId === session.id
      )) {
        if (payment.method === "CASH") {
          addCurrency(expected, payment.currency, Number(payment.amount));
        }
      }
      const counted = {
        CUP: Number(session.countedCUP ?? 0),
        USD: Number(session.countedUSD ?? 0),
      };
      countedCUP = round2(countedCUP + counted.CUP);
      countedUSD = round2(countedUSD + counted.USD);
      differenceCUP = round2(differenceCUP + counted.CUP - expected.CUP);
      differenceUSD = round2(differenceUSD + counted.USD - expected.USD);
    }

    const summaryData = {
      accountId: account.id,
      sessionsClosed: daySessions.length,
      salesCount: daySales.length,
      purchasesCount: dayPurchases.length,
      expensesCount: dayExpenses.length,
      paymentsCount: dayCollections.length,
      salesTotalCUP: round2(salesTotal.CUP),
      salesTotalUSD: round2(salesTotal.USD),
      purchasesTotalCUP: round2(purchasesTotal.CUP),
      purchasesTotalUSD: round2(purchasesTotal.USD),
      expensesTotalCUP: round2(expensesTotal.CUP),
      expensesTotalUSD: round2(expensesTotal.USD),
      collectionsCUP: round2(collectionsTotal.CUP),
      collectionsUSD: round2(collectionsTotal.USD),
      countedCUP,
      countedUSD,
      differenceCUP,
      differenceUSD,
    };
    const summary = await prisma.dailySummary.upsert({
      where: { accountId_date: { accountId: account.id, date: dateKey } },
      update: summaryData,
      create: { date: dateKey, ...summaryData },
    });
    const lineRows = [...lines.values()].map((line) => ({
      dailySummaryId: summary.id,
      kind: line.kind,
      method: line.method,
      currency: line.currency,
      amount: round2(line.amount),
    }));
    if (lineRows.length > 0) {
      await prisma.dailySummaryLine.createMany({ data: lineRows });
    }
  }

  const counts = {
    productos: await prisma.product.count(),
    almacenes: await prisma.warehouse.count(),
    fichas: await prisma.recipe.count(),
    empleados: await prisma.employee.count(),
    turnos: await prisma.workShift.count(),
    clientes: await prisma.customer.count(),
    proveedores: await prisma.supplier.count(),
    compras: await prisma.movement.count({ where: { type: "PURCHASE" } }),
    ventas: await prisma.movement.count({ where: { type: "SALE" } }),
    gastos: await prisma.expense.count(),
    impuestos: await prisma.tax.count(),
    movimientosStock: stockEvents.length,
    pagosRegistrados: await prisma.movementPayment.count(),
    denominacionesCaja: await prisma.cashDenominationCount.count(),
    resumenesDiarios: await prisma.dailySummary.count(),
    cuentas: await prisma.account.count(),
  };

  console.log("Seed completado.");
  console.log(counts);
  console.log("Cuenta Kchiin creada con tasa USD→CUP de 320.");
  console.log("Usuario administrador: admin@negocio.cu / Negocio2026!");
  console.log("Usuario cajero: caja@negocio.cu / Caja2026!");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
