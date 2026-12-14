import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DAY = 24 * 60 * 60 * 1000;

function daysAgo(days, hour = 11) {
  const date = new Date(Date.now() - days * DAY);
  date.setHours(hour, 0, 0, 0);
  return date;
}

function totalOf(items) {
  return Math.round(
    items.reduce((acc, item) => acc + item.quantity * item.unitPrice, 0) * 100
  ) / 100;
}

async function main() {
  const existing = await prisma.product.count();
  if (existing > 0) {
    console.log("Ya hay datos, no se hace seed.");
    return;
  }

  const catAlimentos = await prisma.category.create({
    data: { name: "Alimentos" },
  });
  const catBebidas = await prisma.category.create({
    data: { name: "Bebidas" },
  });
  const catLimpieza = await prisma.category.create({
    data: { name: "Limpieza" },
  });
  const catSnacks = await prisma.category.create({
    data: { name: "Snacks" },
  });

  const almacen = await prisma.warehouse.create({
    data: {
      name: "Almacén principal",
      type: "WAREHOUSE",
      address: "Local principal",
      notes: "Almacén principal del negocio.",
    },
  });
  const ipv = await prisma.warehouse.create({
    data: {
      name: "Piso de venta (IPV)",
      type: "STORE",
      notes: "Inventario disponible para la venta en el punto de venta.",
    },
  });
  const trasero = await prisma.warehouse.create({
    data: {
      name: "Almacén trasero",
      type: "WAREHOUSE",
      address: "Pasillo trasero del local",
      notes: "Reserva de mercancía para reponer el piso de venta.",
    },
  });
  const deposito = await prisma.warehouse.create({
    data: {
      name: "Depósito",
      type: "WAREHOUSE",
      address: "Local anexo",
      notes: "Compras al por mayor y productos de baja rotación.",
    },
  });

  const arroz = await prisma.product.create({
    data: {
      name: "Arroz 1kg",
      sku: "ARR-001",
      unit: "paquete",
      categoryId: catAlimentos.id,
      quantity: 50,
      minStock: 10,
      costPrice: 120,
      salePrice: 150,
      currency: "CUP",
      expirationDate: daysAgo(-180),
    },
  });

  const aceite = await prisma.product.create({
    data: {
      name: "Aceite de soya 1L",
      sku: "ACE-001",
      unit: "botella",
      categoryId: catAlimentos.id,
      quantity: 20,
      minStock: 5,
      costPrice: 280,
      salePrice: 350,
      currency: "CUP",
      expirationDate: daysAgo(-5),
    },
  });

  const refresco = await prisma.product.create({
    data: {
      name: "Refresco 355ml",
      sku: "REF-001",
      unit: "lata",
      categoryId: catBebidas.id,
      quantity: 3,
      minStock: 12,
      costPrice: 45,
      salePrice: 60,
      currency: "CUP",
      expirationDate: daysAgo(-60),
    },
  });

  const cerveza = await prisma.product.create({
    data: {
      name: "Cerveza nacional",
      sku: "CER-001",
      unit: "botella",
      categoryId: catBebidas.id,
      quantity: 48,
      minStock: 12,
      costPrice: 0.35,
      salePrice: 0.5,
      currency: "USD",
      expirationDate: daysAgo(-90),
    },
  });

  const jabon = await prisma.product.create({
    data: {
      name: "Jabón en barra",
      sku: "JAB-001",
      unit: "barra",
      categoryId: catLimpieza.id,
      quantity: 30,
      minStock: 8,
      costPrice: 35,
      salePrice: 50,
      currency: "CUP",
    },
  });

  const leche = await prisma.product.create({
    data: {
      name: "Leche en polvo 400g",
      sku: "LEC-001",
      unit: "lata",
      categoryId: catAlimentos.id,
      quantity: 8,
      minStock: 5,
      costPrice: 1.2,
      salePrice: 1.75,
      currency: "USD",
      expirationDate: daysAgo(2),
    },
  });

  const cafe = await prisma.product.create({
    data: {
      name: "Café molido 250g",
      sku: "CAF-001",
      unit: "paquete",
      categoryId: catAlimentos.id,
      quantity: 15,
      minStock: 6,
      costPrice: 380,
      salePrice: 480,
      currency: "CUP",
      expirationDate: daysAgo(-120),
    },
  });

  const azucar = await prisma.product.create({
    data: {
      name: "Azúcar 1kg",
      sku: "AZU-001",
      unit: "paquete",
      categoryId: catAlimentos.id,
      quantity: 40,
      minStock: 10,
      costPrice: 140,
      salePrice: 180,
      currency: "CUP",
      expirationDate: daysAgo(-240),
    },
  });

  const agua = await prisma.product.create({
    data: {
      name: "Agua 5L",
      sku: "AGU-001",
      unit: "botellón",
      categoryId: catBebidas.id,
      quantity: 12,
      minStock: 6,
      costPrice: 70,
      salePrice: 100,
      currency: "CUP",
      expirationDate: daysAgo(-30),
    },
  });

  const galletas = await prisma.product.create({
    data: {
      name: "Galletas de chocolate",
      sku: "GAL-001",
      unit: "paquete",
      categoryId: catSnacks.id,
      quantity: 24,
      minStock: 8,
      costPrice: 0.6,
      salePrice: 0.9,
      currency: "USD",
      expirationDate: daysAgo(-15),
    },
  });

  const catalog = [
    arroz,
    aceite,
    refresco,
    cerveza,
    jabon,
    leche,
    cafe,
    azucar,
    agua,
    galletas,
  ];
  for (const [index, product] of catalog.entries()) {
    const inStore = Math.max(1, Math.ceil(product.quantity * 0.25));
    const inBack = Math.max(1, Math.floor(product.quantity * 0.2));
    const inDeposit = Math.max(1, Math.floor(product.quantity * 0.1));
    const inMain = Math.max(
      0,
      product.quantity - inStore - inBack - inDeposit
    );
    await prisma.stockLevel.createMany({
      data: [
        { productId: product.id, warehouseId: almacen.id, quantity: inMain },
        { productId: product.id, warehouseId: ipv.id, quantity: inStore },
        { productId: product.id, warehouseId: trasero.id, quantity: inBack },
        { productId: product.id, warehouseId: deposito.id, quantity: inDeposit },
      ],
    });

    const baseDate = daysAgo(160 - index, 8);
    await prisma.stockMovement.create({
      data: {
        type: "ENTRY",
        productId: product.id,
        quantity: product.quantity,
        toWarehouseId: almacen.id,
        unitCost: Number(product.costPrice),
        notes: "Saldo inicial del inventario",
        date: baseDate,
      },
    });
    const transfers = [
      { toWarehouseId: ipv.id, quantity: inStore, notes: "Abastecimiento del IPV" },
      { toWarehouseId: trasero.id, quantity: inBack, notes: "Reserva de reposición" },
      { toWarehouseId: deposito.id, quantity: inDeposit, notes: "Stock de depósito" },
    ];
    for (const [transferIndex, transfer] of transfers.entries()) {
      if (transfer.quantity <= 0) continue;
      await prisma.stockMovement.create({
        data: {
          type: "TRANSFER",
          productId: product.id,
          quantity: transfer.quantity,
          fromWarehouseId: almacen.id,
          toWarehouseId: transfer.toWarehouseId,
          unitCost: Number(product.costPrice),
          notes: transfer.notes,
          date: new Date(baseDate.getTime() + (transferIndex + 1) * 3600000),
        },
      });
    }
  }

  const yordan = await prisma.employee.create({
    data: {
      name: "Yordan Pérez",
      position: "Vendedor",
      phone: "+53 5555 1100",
      salary: 3500,
      salaryCurrency: "CUP",
      payFrequency: "MONTHLY",
      paymentMethod: "CASH",
      workMode: "FULL_TIME",
      hireDate: daysAgo(400, 9),
    },
  });
  const mariaEmployee = await prisma.employee.create({
    data: {
      name: "María López",
      position: "Cajera",
      phone: "+53 5555 2300",
      salary: 3200,
      salaryCurrency: "CUP",
      payFrequency: "MONTHLY",
      paymentMethod: "TRANSFER",
      workMode: "SHIFT",
      hireDate: daysAgo(220, 9),
    },
  });
  const carlosEmployee = await prisma.employee.create({
    data: {
      name: "Carlos Díaz",
      position: "Almacenero",
      phone: "+53 5555 4700",
      salary: 2800,
      salaryCurrency: "CUP",
      payFrequency: "WEEKLY",
      paymentMethod: "CASH",
      workMode: "PART_TIME",
      hireDate: daysAgo(90, 9),
    },
  });

  const activeShiftStart = new Date(Date.now() - 60 * 60 * 1000);
  const activeShiftEnd = new Date(Date.now() + 6 * 60 * 60 * 1000);
  const activeShift = await prisma.workShift.create({
    data: {
      employeeId: yordan.id,
      startAt: activeShiftStart,
      endAt: activeShiftEnd,
      status: "ACTIVE",
      notes: "Turno de apertura",
    },
  });
  await prisma.workShift.create({
    data: {
      employeeId: mariaEmployee.id,
      startAt: new Date(Date.now() + 6 * 60 * 60 * 1000),
      endAt: new Date(Date.now() + 12 * 60 * 60 * 1000),
      status: "SCHEDULED",
      notes: "Turno de cierre",
    },
  });
  await prisma.workShift.create({
    data: {
      employeeId: carlosEmployee.id,
      startAt: daysAgo(-1, 9),
      endAt: daysAgo(-1, 17),
      status: "SCHEDULED",
      notes: "Reposición del IPV",
    },
  });

  await prisma.tax.createMany({
    data: [
      {
        name: "ONAT trimestral",
        amount: 1200,
        currency: "CUP",
        frequency: "QUARTERLY",
        dueDate: daysAgo(-12, 10),
        periodLabel: "Trimestre actual",
        notes: "Declaración trimestral.",
      },
      {
        name: "Licencia comercial",
        amount: 600,
        currency: "CUP",
        frequency: "YEARLY",
        dueDate: daysAgo(-4, 10),
        periodLabel: "Año en curso",
      },
      {
        name: "Impuesto aduanal",
        amount: 15,
        currency: "USD",
        frequency: "MONTHLY",
        dueDate: daysAgo(-25, 10),
        notes: "Sobre importaciones del mes.",
      },
    ],
  });

  const estrella = await prisma.supplier.create({
    data: {
      name: "Distribuidora La Estrella",
      contact: "Luis Fernández",
      phone: "+53 5555 1201",
      notes: "Entrega los martes. Pago a 15 días.",
    },
  });
  const caribe = await prisma.supplier.create({
    data: {
      name: "Importadora Caribe",
      contact: "Elena Rojas",
      phone: "+53 5555 3402",
      notes: "Productos importados en USD.",
    },
  });
  const agro = await prisma.supplier.create({
    data: {
      name: "AgroSur",
      contact: "Pedro Santana",
      phone: "+53 5555 8877",
      notes: "Alimentos y bebidas nacionales.",
    },
  });

  const maria = await prisma.customer.create({
    data: {
      name: "María Pérez",
      phone: "+53 5555 0101",
      address: "Calle 23 #456",
      notes: "Pasa a pagar los viernes.",
    },
  });
  const carlos = await prisma.customer.create({
    data: {
      name: "Carlos Ruiz",
      phone: "+53 5555 0232",
      address: "Reparto Vista Alegre",
    },
  });
  const ana = await prisma.customer.create({
    data: {
      name: "Ana González",
      phone: "+53 5555 0415",
      address: "Avenida Central 89",
      notes: "Cliente de la tienda desde hace años.",
    },
  });

  async function purchase({
    days,
    supplierId,
    currency,
    method,
    notes,
    items,
    warehouseId = almacen.id,
    employeeId = yordan.id,
  }) {
    const createdAt = daysAgo(days, 9);
    return prisma.movement.create({
      data: {
        type: "PURCHASE",
        date: createdAt,
        createdAt,
        currency,
        paymentMethod: method,
        paidAmount: totalOf(items),
        supplierId,
        warehouseId,
        employeeId,
        notes,
        items: {
          create: items.map((item) => ({
            ...item,
            unitCost: item.unitPrice,
          })),
        },
      },
    });
  }

  async function sale({
    days,
    hour = 11,
    currency,
    method = "CASH",
    customerId,
    paidAmount,
    notes,
    items,
    status = "COMPLETED",
    dueDate,
    employeeId = yordan.id,
  }) {
    const createdAt = daysAgo(days, hour);
    const total = totalOf(items);
    return prisma.movement.create({
      data: {
        type: "SALE",
        status,
        date: createdAt,
        createdAt,
        dueDate: dueDate ?? null,
        currency,
        paymentMethod: method,
        paidAmount:
          method === "CREDIT" ? (paidAmount ?? 0) : total,
        customerId: customerId ?? null,
        warehouseId: ipv.id,
        employeeId,
        notes,
        items: {
          create: items.map((item) => ({ ...item })),
        },
      },
    });
  }

  async function loss({ days, currency, notes, items, employeeId = carlosEmployee.id }) {
    const createdAt = daysAgo(days, 17);
    return prisma.movement.create({
      data: {
        type: "LOSS",
        date: createdAt,
        createdAt,
        currency,
        paymentMethod: "CASH",
        paidAmount: 0,
        warehouseId: trasero.id,
        employeeId,
        notes,
        items: {
          create: items.map((item) => ({
            ...item,
            unitCost: item.unitPrice,
          })),
        },
      },
    });
  }

  await purchase({
    days: 150,
    supplierId: estrella.id,
    currency: "CUP",
    method: "CASH",
    notes: "Reposición mensual",
    items: [
      { productId: arroz.id, quantity: 30, unitPrice: 120 },
      { productId: azucar.id, quantity: 20, unitPrice: 140 },
      { productId: cafe.id, quantity: 10, unitPrice: 380 },
    ],
  });

  await purchase({
    days: 95,
    supplierId: caribe.id,
    currency: "USD",
    method: "TRANSFER",
    notes: "Importación de bebidas y lácteos",
    items: [
      { productId: cerveza.id, quantity: 48, unitPrice: 0.35 },
      { productId: leche.id, quantity: 12, unitPrice: 1.2 },
      { productId: galletas.id, quantity: 24, unitPrice: 0.6 },
    ],
  });

  await purchase({
    days: 45,
    supplierId: agro.id,
    currency: "CUP",
    method: "CASH",
    notes: "Compra de aceite y aseo",
    items: [
      { productId: aceite.id, quantity: 10, unitPrice: 280 },
      { productId: jabon.id, quantity: 20, unitPrice: 35 },
      { productId: agua.id, quantity: 12, unitPrice: 70 },
    ],
  });

  await purchase({
    days: 8,
    supplierId: estrella.id,
    currency: "CUP",
    method: "CASH",
    notes: "Reposición de refrescos",
    items: [{ productId: refresco.id, quantity: 12, unitPrice: 45 }],
  });

  await sale({
    days: 142,
    currency: "CUP",
    notes: "Venta de mostrador",
    items: [
      { productId: arroz.id, quantity: 12, unitPrice: 150, unitCost: 120 },
      { productId: azucar.id, quantity: 8, unitPrice: 180, unitCost: 140 },
    ],
  });

  await sale({
    days: 128,
    currency: "USD",
    method: "TRANSFER",
    notes: "Pedido al por mayor",
    items: [
      { productId: cerveza.id, quantity: 18, unitPrice: 0.5, unitCost: 0.35 },
      { productId: galletas.id, quantity: 8, unitPrice: 0.9, unitCost: 0.6 },
    ],
  });

  await sale({
    days: 96,
    currency: "CUP",
    items: [
      { productId: aceite.id, quantity: 6, unitPrice: 350, unitCost: 280 },
      { productId: jabon.id, quantity: 5, unitPrice: 50, unitCost: 35 },
    ],
  });

  await sale({
    days: 78,
    currency: "USD",
    notes: "Venta de fin de semana",
    items: [
      { productId: cerveza.id, quantity: 12, unitPrice: 0.5, unitCost: 0.35 },
      { productId: leche.id, quantity: 2, unitPrice: 1.75, unitCost: 1.2 },
    ],
  });

  await sale({
    days: 64,
    currency: "CUP",
    items: [
      { productId: arroz.id, quantity: 10, unitPrice: 150, unitCost: 120 },
      { productId: cafe.id, quantity: 3, unitPrice: 480, unitCost: 380 },
    ],
  });

  await sale({
    days: 40,
    currency: "CUP",
    method: "TRANSFER",
    items: [
      { productId: agua.id, quantity: 4, unitPrice: 100, unitCost: 70 },
      { productId: azucar.id, quantity: 6, unitPrice: 180, unitCost: 140 },
    ],
  });

  await sale({
    days: 30,
    currency: "USD",
    items: [
      { productId: galletas.id, quantity: 10, unitPrice: 0.9, unitCost: 0.6 },
      { productId: cerveza.id, quantity: 6, unitPrice: 0.5, unitCost: 0.35 },
    ],
  });

  await sale({
    days: 22,
    currency: "CUP",
    customerId: ana.id,
    method: "CREDIT",
    paidAmount: 500,
    notes: "Compra fiada de la semana",
    items: [
      { productId: azucar.id, quantity: 4, unitPrice: 180, unitCost: 140 },
      { productId: cafe.id, quantity: 2, unitPrice: 480, unitCost: 380 },
    ],
  });

  await sale({
    days: 12,
    currency: "USD",
    customerId: carlos.id,
    method: "CREDIT",
    paidAmount: 1,
    notes: "Fiado de cervezas",
    items: [
      { productId: cerveza.id, quantity: 6, unitPrice: 0.5, unitCost: 0.35 },
    ],
  });

  await sale({
    days: 7,
    currency: "CUP",
    method: "TRANSFER",
    items: [
      { productId: refresco.id, quantity: 2, unitPrice: 60, unitCost: 45 },
      { productId: aceite.id, quantity: 2, unitPrice: 350, unitCost: 280 },
    ],
  });

  await sale({
    days: 2,
    currency: "CUP",
    items: [
      { productId: arroz.id, quantity: 4, unitPrice: 150, unitCost: 120 },
      { productId: jabon.id, quantity: 2, unitPrice: 50, unitCost: 35 },
    ],
  });

  await sale({
    days: 0,
    hour: 9,
    currency: "CUP",
    customerId: maria.id,
    method: "CREDIT",
    paidAmount: 200,
    notes: "Fiado de arroz y aceite",
    items: [
      { productId: arroz.id, quantity: 2, unitPrice: 150, unitCost: 120 },
      { productId: aceite.id, quantity: 1, unitPrice: 350, unitCost: 280 },
    ],
  });

  await sale({
    days: 0,
    hour: 10,
    currency: "CUP",
    items: [
      { productId: agua.id, quantity: 2, unitPrice: 100, unitCost: 70 },
      { productId: refresco.id, quantity: 1, unitPrice: 60, unitCost: 45 },
    ],
  });

  await sale({
    days: 0,
    hour: 11,
    currency: "USD",
    method: "TRANSFER",
    items: [
      { productId: cerveza.id, quantity: 4, unitPrice: 0.5, unitCost: 0.35 },
      { productId: galletas.id, quantity: 3, unitPrice: 0.9, unitCost: 0.6 },
    ],
  });

  await sale({
    days: 0,
    hour: 12,
    currency: "CUP",
    customerId: carlos.id,
    method: "CREDIT",
    status: "OPEN",
    paidAmount: 0,
    dueDate: daysAgo(-7, 12),
    notes: "Orden abierta: pasa a pagar el viernes",
    employeeId: mariaEmployee.id,
    items: [
      { productId: arroz.id, quantity: 3, unitPrice: 150, unitCost: 120 },
      { productId: azucar.id, quantity: 2, unitPrice: 180, unitCost: 140 },
    ],
  });

  await loss({
    days: 1,
    currency: "USD",
    notes: "Producto vencido · lote de leche pasó de fecha",
    items: [
      { productId: leche.id, quantity: 2, unitPrice: 1.2 },
    ],
  });

  await loss({
    days: 9,
    currency: "CUP",
    notes: "Rotura · se cayó una caja de refrescos",
    items: [{ productId: refresco.id, quantity: 3, unitPrice: 45 }],
  });

  const payments = [
    {
      customerId: ana.id,
      amount: 300,
      currency: "CUP",
      method: "CASH",
      days: 6,
      notes: "Abono de fiado",
    },
    {
      customerId: carlos.id,
      amount: 0.5,
      currency: "USD",
      method: "CASH",
      days: 4,
      notes: "Abono parcial",
    },
    {
      customerId: maria.id,
      amount: 100,
      currency: "CUP",
      method: "CASH",
      days: 0,
      notes: "Abono de la mañana",
    },
  ];
  for (const payment of payments) {
    const createdAt = daysAgo(payment.days, 12);
    await prisma.customerPayment.create({
      data: {
        customerId: payment.customerId,
        amount: payment.amount,
        currency: payment.currency,
        method: payment.method,
        date: createdAt,
        createdAt,
        notes: payment.notes,
      },
    });
  }

  const expenses = [
    {
      category: "Alquiler",
      description: "Alquiler del local",
      amount: 3500,
      currency: "CUP",
      method: "CASH",
      days: 30,
    },
    {
      category: "Salarios",
      description: "Pago del ayudante",
      amount: 2500,
      currency: "CUP",
      method: "CASH",
      days: 15,
    },
    {
      category: "Electricidad",
      description: "Factura de la luz",
      amount: 450,
      currency: "CUP",
      method: "TRANSFER",
      days: 5,
    },
    {
      category: "Internet",
      description: "Plan de datos del negocio",
      amount: 1200,
      currency: "CUP",
      method: "TRANSFER",
      days: 4,
    },
    {
      category: "Transporte",
      description: "Flete de mercancía",
      amount: 0.8,
      currency: "USD",
      method: "CASH",
      days: 2,
    },
  ];
  for (const expense of expenses) {
    const createdAt = daysAgo(expense.days, 15);
    await prisma.expense.create({
      data: {
        category: expense.category,
        description: expense.description,
        amount: expense.amount,
        currency: expense.currency,
        method: expense.method,
        date: createdAt,
        createdAt,
      },
    });
  }

  const closedOpened = daysAgo(10, 9);
  const closedClosed = daysAgo(10, 18);
  await prisma.cashSession.create({
    data: {
      openedAt: closedOpened,
      closedAt: closedClosed,
      openingCUP: 1000,
      openingUSD: 25,
      countedCUP: 1000,
      countedUSD: 25,
      notes: "Turno de prueba sin movimientos",
      employeeId: mariaEmployee.id,
      createdAt: closedOpened,
    },
  });

  await prisma.cashSession.create({
    data: {
      openedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      openingCUP: 1500,
      openingUSD: 50,
      notes: "Turno del día",
      employeeId: yordan.id,
      workShiftId: activeShift.id,
      autoCloseAt: activeShiftEnd,
    },
  });

  console.log(
    "Seed completado: almacenes, stock, empleados, turnos, impuestos, productos, clientes, proveedores, compras, ventas, gastos, caja y pérdidas."
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
