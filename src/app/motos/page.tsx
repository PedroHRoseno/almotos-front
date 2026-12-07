"use client";

import { useState, useEffect, useCallback } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Bike, ChevronLeft, ChevronRight, DollarSign, Eye, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { DockedForm } from "@/components/layout/form-dock";
import { FormVeiculo } from "@/components/forms/form-veiculo";
import { FormVenda } from "@/components/forms/form-venda";
import { isVehicleAvailable } from "@/lib/vehicle-status";
import { api } from "@/lib/api";
import { formatBRL } from "@/lib/masks";
import { plateLabel, vehicleKey } from "@/lib/vehicle-ref";
import { formatFipePercent } from "@/lib/fipe-compare";
import { isFinanceRole } from "@/lib/roles";
import { useAuth } from "@/contexts/AuthContext";
import type { OwnershipKind, Vehicle } from "@/types";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const PAGE_SIZE_OPTIONS = [5, 10, 20, 50] as const;
const DEFAULT_PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 400;
const DEFAULT_SORT = "createdAt,desc";

type SortField =
  | "createdAt"
  | "licensePlate"
  | "brand"
  | "modelName"
  | "manufactureYear"
  | "modelYear"
  | "kilometersDriven"
  | "suggestedPrice";

function parseSort(sort: string): { field: string; dir: "asc" | "desc" } {
  const [field, dir] = sort.split(",");
  return { field: field || "createdAt", dir: dir === "asc" ? "asc" : "desc" };
}

function FipeStockBadge({ vehicle }: { vehicle: Vehicle }) {
  const pct = vehicle.fipeDiscountPercentage;
  if (pct == null || vehicle.fipeValue == null) return null;
  if (vehicle.isBelowFipe) {
    return (
      <Badge variant="success" className="px-2 py-0.5 text-[10px]">
        🔥 {formatFipePercent(pct)}% abaixo
      </Badge>
    );
  }
  if (pct > 3) {
    return (
      <Badge variant="destructive" className="px-2 py-0.5 text-[10px]">
        {formatFipePercent(pct)}% acima
      </Badge>
    );
  }
  return (
    <Badge variant="warning" className="px-2 py-0.5 text-[10px]">
      Na FIPE
    </Badge>
  );
}

function FipeCell({ vehicle }: { vehicle: Vehicle }) {
  if (vehicle.fipeValue == null || vehicle.fipeDiscountPercentage == null) {
    return <span className="text-xs text-ink-subtle">—</span>;
  }
  return (
    <div className="flex flex-col items-start gap-1" title={`FIPE: ${formatBRL(vehicle.fipeValue)}`}>
      <FipeStockBadge vehicle={vehicle} />
      <span className="text-[11px] tabular-nums text-ink-subtle">{formatBRL(vehicle.fipeValue)}</span>
    </div>
  );
}

function SortableHead({
  label,
  field,
  sort,
  onSort,
  className,
  defaultDir = "asc",
}: {
  label: string;
  field: SortField;
  sort: string;
  onSort: (next: string) => void;
  className?: string;
  defaultDir?: "asc" | "desc";
}) {
  const current = parseSort(sort);
  const active = current.field === field;
  const Icon = !active ? ArrowUpDown : current.dir === "asc" ? ArrowUp : ArrowDown;

  return (
    <TableHead
      className={className}
      aria-sort={active ? (current.dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md text-left font-medium text-ink-subtle hover:text-ink"
        title="Ordenar"
        onClick={() => {
          const nextDir = active ? (current.dir === "asc" ? "desc" : "asc") : defaultDir;
          onSort(`${field},${nextDir}`);
        }}
      >
        {label}
        <Icon className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>
    </TableHead>
  );
}

function SegmentedFilter<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">{label}</span>
      <div
        role="group"
        aria-label={`Filtrar ${label.toLowerCase()}`}
        className="inline-flex h-9 items-center rounded-full border border-line bg-surface/60 p-0.5"
      >
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(opt.value)}
              className={cn(
                "h-full whitespace-nowrap rounded-full px-3 text-sm font-medium transition-colors duration-200",
                active ? "bg-brand/15 text-brand" : "text-ink-muted hover:text-ink"
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type StockFilter = "TODOS" | "SIM" | "NAO";
type PublishedFilter = "TODOS" | "PUBLICADOS" | "NAO_PUBLICADOS";
type OwnershipFilter = "TODOS" | OwnershipKind;

function formatKm(val: number) {
  return new Intl.NumberFormat("pt-BR").format(val) + " km";
}

const HEX_REGEX = /^#[0-9A-Fa-f]{6}$/;
function isHexColor(s: string | null | undefined): boolean {
  return !!s && HEX_REGEX.test(s);
}

function stockFilterToInStock(filter: StockFilter): boolean | undefined {
  if (filter === "SIM") return true;
  if (filter === "NAO") return false;
  return undefined;
}

function publishedFilterToPublished(filter: PublishedFilter): boolean | undefined {
  if (filter === "PUBLICADOS") return true;
  if (filter === "NAO_PUBLICADOS") return false;
  return undefined;
}

export default function MotosPage() {
  const router = useRouter();
  const { user } = useAuth();
  const isFinance = isFinanceRole(user?.role);
  const [veiculos, setVeiculos] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ type: "create" } | { type: "sell"; plate: string } | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [stockFilter, setStockFilter] = useState<StockFilter>("TODOS");
  const [publishedFilter, setPublishedFilter] = useState<PublishedFilter>("TODOS");
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>("TODOS");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
      setPage(0);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  const fetchVehicles = useCallback(() => {
    setLoading(true);
    const search = debouncedSearchTerm.trim() || undefined;
    api.vehicles
      .listar(page, pageSize, {
        search,
        inStock: stockFilterToInStock(stockFilter),
        published: publishedFilterToPublished(publishedFilter),
        ownershipKind: ownershipFilter === "TODOS" ? undefined : ownershipFilter,
        sort,
      })
      .then((response) => {
        setVeiculos(response.content || []);
        setTotalElements(response.totalElements || 0);
        setTotalPages(response.totalPages || 0);
      })
      .catch((err: unknown) => {
        console.error("[Motos] Erro ao carregar veículos:", err);
        toast.error(
          err instanceof Error && err.message
            ? `Erro ao carregar veículos: ${err.message}`
            : "Erro ao carregar veículos. Tente novamente."
        );
        setVeiculos([]);
        setTotalElements(0);
        setTotalPages(0);
      })
      .finally(() => setLoading(false));
  }, [page, pageSize, sort, debouncedSearchTerm, stockFilter, publishedFilter, ownershipFilter]);

  useEffect(() => {
    fetchVehicles();
  }, [fetchVehicles]);

  const handleCadastroSuccess = (ref: string) => {
    setModal(null);
    if (!ref) {
      fetchVehicles();
      return;
    }
    router.push(`/motos/${encodeURIComponent(ref)}`);
  };

  const applySort = (next: string) => {
    setSort(next);
    setPage(0);
  };

  const hasActiveFilters =
    debouncedSearchTerm.trim() !== "" ||
    stockFilter !== "TODOS" ||
    publishedFilter !== "TODOS" ||
    ownershipFilter !== "TODOS" ||
    sort !== DEFAULT_SORT;

  const clearFilters = () => {
    setSearchTerm("");
    setDebouncedSearchTerm("");
    setStockFilter("TODOS");
    setPublishedFilter("TODOS");
    setOwnershipFilter("TODOS");
    setSort(DEFAULT_SORT);
    setPage(0);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink">Motos</h1>
          <p className="text-ink-muted">
            {isFinance
              ? "Vitrine interna para simulação. Sem custos, lucro ou ações de compra e venda."
              : "Gerencie o inventário de motos. Pesquise, filtre e cadastre novos veículos."}
          </p>
        </div>
        {!isFinance && (
        <Button onClick={() => setModal({ type: "create" })} className="shrink-0">
          <Plus className="mr-2 h-4 w-4" />
          Cadastrar veículo
        </Button>
        )}
      </div>

      <div className="rounded-card border border-line-soft bg-surface">
        <div className="flex flex-col gap-4 p-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
            <Input
              placeholder="Buscar por placa, marca, modelo ou ano (ex.: Pop 2025)…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
              <SegmentedFilter
                label="Estoque"
                value={stockFilter}
                onChange={(v) => {
                  setStockFilter(v);
                  setPage(0);
                }}
                options={[
                  { value: "TODOS", label: "Todos" },
                  { value: "SIM", label: "Em estoque" },
                  { value: "NAO", label: "Fora" },
                ]}
              />
              <SegmentedFilter
                label="Catálogo"
                value={publishedFilter}
                onChange={(v) => {
                  setPublishedFilter(v);
                  setPage(0);
                }}
                options={[
                  { value: "TODOS", label: "Todas" },
                  { value: "PUBLICADOS", label: "Publicadas" },
                  { value: "NAO_PUBLICADOS", label: "Não publicadas" },
                ]}
              />
              <SegmentedFilter
                label="Origem"
                value={ownershipFilter}
                onChange={(v) => {
                  setOwnershipFilter(v);
                  setPage(0);
                }}
                options={[
                  { value: "TODOS", label: "Todas" },
                  { value: "OWN", label: "Próprias" },
                  { value: "THIRD_PARTY", label: "De terceiro" },
                ]}
              />
            </div>
            <div className="flex w-full flex-col gap-1.5 sm:w-auto">
              <span className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">Ordenar por</span>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Select
                  value={sort}
                  onValueChange={(value) => applySort(value)}
                >
                  <SelectTrigger className="h-9 w-full sm:w-[220px]" aria-label="Ordenar listagem">
                    <SelectValue placeholder="Ordenar" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectLabel>Cadastro</SelectLabel>
                      <SelectItem value="createdAt,desc">Mais recente</SelectItem>
                      <SelectItem value="createdAt,asc">Mais antiga</SelectItem>
                    </SelectGroup>
                    <SelectGroup>
                      <SelectLabel>Preço e km</SelectLabel>
                      <SelectItem value="suggestedPrice,desc">Maior preço</SelectItem>
                      <SelectItem value="suggestedPrice,asc">Menor preço</SelectItem>
                      <SelectItem value="kilometersDriven,asc">Menor km</SelectItem>
                      <SelectItem value="kilometersDriven,desc">Maior km</SelectItem>
                    </SelectGroup>
                    <SelectGroup>
                      <SelectLabel>Ano</SelectLabel>
                      <SelectItem value="modelYear,desc">Ano modelo mais novo</SelectItem>
                      <SelectItem value="modelYear,asc">Ano modelo mais antigo</SelectItem>
                      <SelectItem value="manufactureYear,desc">Ano fabricação mais novo</SelectItem>
                      <SelectItem value="manufactureYear,asc">Ano fabricação mais antigo</SelectItem>
                    </SelectGroup>
                    <SelectGroup>
                      <SelectLabel>Alfabética</SelectLabel>
                      <SelectItem value="licensePlate,asc">Placa A–Z</SelectItem>
                      <SelectItem value="licensePlate,desc">Placa Z–A</SelectItem>
                      <SelectItem value="brand,asc">Marca A–Z</SelectItem>
                      <SelectItem value="brand,desc">Marca Z–A</SelectItem>
                      <SelectItem value="modelName,asc">Modelo A–Z</SelectItem>
                      <SelectItem value="modelName,desc">Modelo Z–A</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {hasActiveFilters && (
                  <Button variant="ghost" size="sm" className="h-9 shrink-0" onClick={clearFilters}>
                    <X className="mr-1 h-4 w-4" />
                    Limpar filtros
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="border-t">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-ink-muted">
              Carregando…
            </div>
          ) : veiculos.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-ink-muted">
              <Bike className="h-10 w-10" />
              <p>
                {!hasActiveFilters
                  ? "Nenhum veículo cadastrado."
                  : "Nenhum resultado para os filtros aplicados."}
              </p>
              {hasActiveFilters && (
                <Button
                  variant="outline"
                  onClick={clearFilters}
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableHead label="Placa" field="licensePlate" sort={sort} onSort={applySort} className="w-28" />
                    <SortableHead label="Marca" field="brand" sort={sort} onSort={applySort} />
                    <SortableHead label="Modelo" field="modelName" sort={sort} onSort={applySort} />
                    <TableHead className="w-16">Status</TableHead>
                    <SortableHead
                      label="Ano fab."
                      field="manufactureYear"
                      sort={sort}
                      onSort={applySort}
                      className="w-24"
                      defaultDir="desc"
                    />
                    <SortableHead
                      label="Ano mod."
                      field="modelYear"
                      sort={sort}
                      onSort={applySort}
                      className="w-24"
                      defaultDir="desc"
                    />
                    <TableHead>Cor</TableHead>
                    <SortableHead
                      label="Quilometragem"
                      field="kilometersDriven"
                      sort={sort}
                      onSort={applySort}
                      className="text-right"
                      defaultDir="asc"
                    />
                    <SortableHead
                      label="Preço sugerido"
                      field="suggestedPrice"
                      sort={sort}
                      onSort={applySort}
                      className="text-right"
                      defaultDir="desc"
                    />
                    <TableHead className="w-28">vs FIPE</TableHead>
                    <TableHead className="w-28">Origem</TableHead>
                    <TableHead className="w-28">Estoque</TableHead>
                    <TableHead className="w-28">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {veiculos.map((v) => (
                    <TableRow key={vehicleKey(v)}>
                      <TableCell className="font-medium tabular-nums">{plateLabel(v.licensePlate, v.internalCode)}</TableCell>
                      <TableCell>{(v.brand ?? "").replace(/_/g, " ")}</TableCell>
                      <TableCell>{v.modelName}</TableCell>
                      <TableCell>
                        {v.published ? (
                          <span title="Publicado no catálogo" className="inline-flex items-center gap-1 text-emerald-600">
                            <span className="h-2 w-2 rounded-full bg-emerald-500" />
                            <span className="text-xs">Público</span>
                          </span>
                        ) : (
                          <span title="Não publicado" className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">{v.manufactureYear}</TableCell>
                      <TableCell className="tabular-nums">{v.modelYear}</TableCell>
                      <TableCell>
                        {v.color && isHexColor(v.color) ? (
                          <span
                            className="inline-block h-6 w-6 shrink-0 rounded border border-border"
                            style={{ backgroundColor: v.color }}
                            title={v.color}
                          />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatKm(v.kilometersDriven)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-col items-end gap-1">
                          <span className="tabular-nums">
                            {v.suggestedPrice != null ? formatBRL(v.suggestedPrice) : "—"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <FipeCell vehicle={v} />
                      </TableCell>
                      <TableCell className="text-xs">
                        {v.ownershipKind === "THIRD_PARTY"
                          ? v.ownerName || "Terceiro"
                          : "Própria"}
                      </TableCell>
                      <TableCell>
                        <Badge variant={v.inStock ? "success" : "secondary"}>
                          {v.inStock ? "Em estoque" : "Fora"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Link href={`/motos/${encodeURIComponent(vehicleKey(v))}`}>
                            <Button variant="ghost" size="icon" className="h-8 w-8" title="Abrir ficha">
                              <Eye className="h-4 w-4" />
                            </Button>
                          </Link>
                          {isVehicleAvailable(v) && !isFinance && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              title="Vender veículo"
                              onClick={() => setModal({ type: "sell", plate: vehicleKey(v) })}
                            >
                              <DollarSign className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="flex flex-col gap-4 border-t px-2 md:px-4 py-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs md:text-sm text-muted-foreground">Itens por página:</span>
                      <Select
                        value={String(pageSize)}
                        onValueChange={(v) => {
                          setPageSize(Number(v) as (typeof PAGE_SIZE_OPTIONS)[number]);
                          setPage(0);
                        }}
                      >
                        <SelectTrigger className="w-[80px] md:w-[100px] text-xs md:text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PAGE_SIZE_OPTIONS.map((n) => (
                            <SelectItem key={n} value={String(n)}>
                              {n}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <span className="text-xs md:text-sm text-muted-foreground">
                      Mostrando {page * pageSize + 1} a {Math.min((page + 1) * pageSize, totalElements)} de {totalElements} {totalElements === 1 ? "veículo" : "veículos"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 md:gap-2 w-full sm:w-auto justify-center sm:justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage(0)}
                      disabled={page <= 0}
                      className="text-xs md:text-sm px-2 md:px-3"
                    >
                      <span className="hidden sm:inline">Primeira</span>
                      <span className="sm:hidden">1ª</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.max(0, p - 1))}
                      disabled={page <= 0}
                      className="text-xs md:text-sm px-2 md:px-3"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span className="hidden sm:inline ml-1">Anterior</span>
                    </Button>
                    <span className="text-xs md:text-sm text-muted-foreground min-w-[80px] md:min-w-[100px] text-center px-2">
                      {page + 1}/{Math.max(1, totalPages)}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                      disabled={page >= totalPages - 1}
                      className="text-xs md:text-sm px-2 md:px-3"
                    >
                      <span className="hidden sm:inline mr-1">Próxima</span>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage(totalPages - 1)}
                      disabled={page >= totalPages - 1}
                      className="text-xs md:text-sm px-2 md:px-3"
                    >
                      <span className="hidden sm:inline">Última</span>
                      <span className="sm:hidden">Últ.</span>
                    </Button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <DockedForm
        id={"vehicle:create"}
        open={!isFinance && modal?.type === "create"}
        onOpenChange={(open) => !open && setModal(null)}
        title={"Cadastrar veículo"}
        description={"Fotos e recorte ficam na ficha depois do cadastro."}
      >
        <FormVeiculo
          insideModal
          includePhotos={false}
          includeCatalogFields
          onSuccessWithPlate={handleCadastroSuccess}
        />
      </DockedForm>

      <DockedForm
        id={`sale:${modal?.type === "sell" ? modal.plate : ""}`}
        open={!isFinance && modal?.type === "sell"}
        onOpenChange={(open) => !open && setModal(null)}
        title={"Vender veículo"}
      >
        {modal?.type === "sell" && (
          <FormVenda
            insideModal
            defaultPlate={modal.plate}
            onSuccess={() => {
              setModal(null);
              fetchVehicles();
            }}
          />
        )}
      </DockedForm>
    </div>
  );
}
