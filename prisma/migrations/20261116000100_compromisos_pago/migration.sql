-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "compromiso_id" TEXT,
ADD COLUMN     "motivo_exceso" TEXT;

-- CreateTable
CREATE TABLE "compromisos_pago" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "monto_total" DECIMAL(12,2) NOT NULL,
    "beneficiario" TEXT,
    "notas" TEXT,
    "cerrado" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by_id" TEXT NOT NULL,

    CONSTRAINT "compromisos_pago_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "compromisos_pago_project_id_idx" ON "compromisos_pago"("project_id");

-- CreateIndex
CREATE INDEX "Expense_compromiso_id_idx" ON "Expense"("compromiso_id");

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_compromiso_id_fkey" FOREIGN KEY ("compromiso_id") REFERENCES "compromisos_pago"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compromisos_pago" ADD CONSTRAINT "compromisos_pago_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compromisos_pago" ADD CONSTRAINT "compromisos_pago_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
