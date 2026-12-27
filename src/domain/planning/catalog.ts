import type { BaseUnit, CatalogEntry, SuggestionGroup } from './types';
import { normalizeSearchText } from './units';

export interface SuggestionSourceInfo {
  readonly id: 'senado' | 'pbh' | 'kids';
  readonly label: string;
  readonly url: string;
  readonly note: string;
}

export const SUGGESTION_SOURCES: readonly SuggestionSourceInfo[] = [
  {
    id: 'senado',
    label: 'Manual de Eventos do Senado Federal, p. 191–193',
    url: 'https://www12.senado.leg.br/manualdecomunicacao/manual-de-eventos#page=192',
    note: 'Referência institucional de eventos; não é tabela universal para festas domésticas ou infantis.',
  },
  {
    id: 'pbh',
    label: 'Manual de Buffet Saudável e Sustentável (PBH), pp. 101–102',
    url: 'https://prefeitura.pbh.gov.br/sites/default/files/estrutura-de-governo/smasac/2018/documentos/manual_buffet_saudavel_e_sustentavel.pdf#page=101',
    note: 'Referência contextualizada por tipo de serviço, duração, perfil e cardápio.',
  },
  {
    id: 'kids',
    label: 'Referência complementar para festas infantis',
    url: 'https://assistente.com.br/festas/calculadora-festa-infantil/',
    note: 'Apoio inicial para faixas infantis; revise conforme idade, perfil e fornecedor.',
  },
] as const;

const ALCOHOLIC_ITEM_NAMES = new Set([
  'Cerveja',
  'Vinho tinto',
  'Vinho branco',
  'Espumante',
  'Destilados',
]);

interface RawCategoryDef {
  readonly category: string;
  readonly unit: BaseUnit;
  readonly group: SuggestionGroup;
  readonly names: string;
}

/**
 * Catálogo base de 203 entradas preservado da referência aprovada R06/R08 (catalog-r06.js).
 * As entradas são nomes e unidades base; coeficientes só são sugeridos para grupos respaldados.
 */
const RAW_CATEGORIES: readonly RawCategoryDef[] = [
  {
    category: 'Salgados fritos',
    unit: 'un',
    group: 'salgados',
    names:
      'Coxinha|Risoles|Bolinha de queijo|Quibe|Croquete|Pastel|Enroladinho frito|Bolinho de bacalhau|Bolinho de carne|Bolinho de mandioca|Bolinho de queijo|Pastel de queijo|Pastel de carne|Pastel de pizza|Batata recheada mini',
  },
  {
    category: 'Salgados assados',
    unit: 'un',
    group: 'salgados',
    names:
      'Empadinha|Esfiha|Mini pizza|Pão de queijo|Enroladinho assado|Joelho|Mini quiche|Folhado|Empada de palmito|Empada de frango|Mini calzone|Mini torta salgada|Mini croissant|Mini pão recheado|Vol-au-vent',
  },
  {
    category: 'Doces',
    unit: 'un',
    group: 'doces',
    names:
      'Brigadeiro|Beijinho|Cajuzinho|Casadinho|Bicho de pé|Brigadeiro branco|Trufa|Bombom|Olho de sogra|Camafeu|Doce de leite|Mini churros|Macaron|Palha italiana|Docinho de coco|Docinho de amendoim|Surpresa de uva|Quindim|Mini brownie|Cupcake',
  },
  {
    category: 'Sobremesas',
    unit: 'g',
    group: 'sobremesa',
    names:
      'Bolo|Bolo de chocolate|Bolo de morango|Bolo de brigadeiro|Bolo de cenoura|Torta doce|Pudim|Mousse|Sorvete|Gelatina|Pavê|Manjar|Cheesecake|Frutas|Salada de frutas|Banoffee|Tiramisu|Cocada',
  },
  {
    category: 'Lanches',
    unit: 'un',
    group: 'lanches',
    names:
      'Mini sanduíche|Sanduíche natural|Sanduíche de metro|Cachorro-quente|Hambúrguer|Mini hambúrguer|Crepe|Tapioca|Pão com carne|Pão com frango|Wrap|Pizza individual|Pipoca em porção|Espetinho de fruta|Canapé|Bruschetta',
  },
  {
    category: 'Refeições',
    unit: 'g',
    group: 'refeicao',
    names:
      'Arroz cozido|Arroz à grega|Risoto|Macarrão|Lasanha|Nhoque|Ravioli|Estrogonofe de frango|Estrogonofe de carne|Frango assado|Carne assada|Peixe assado|Feijão|Feijoada|Legumes cozidos|Salada verde|Salada de batata|Purê de batata|Mandioca|Polenta|Torta salgada',
  },
  {
    category: 'Churrasco',
    unit: 'g',
    group: 'carne',
    names:
      'Picanha|Alcatra|Fraldinha|Costela|Maminha|Contrafilé|Cupim|Linguiça|Coração de frango|Sobrecoxa|Asa de frango|Lombo suíno|Costelinha suína|Espetinho de carne|Espetinho de frango|Queijo coalho',
  },
  {
    category: 'Acompanhamentos',
    unit: 'g',
    group: 'acomp',
    names:
      'Farofa|Vinagrete|Maionese|Pão de alho|Salada de repolho|Batata frita|Mandioca frita|Molho de alho|Molho barbecue|Queijos|Frios|Azeitonas|Amendoim|Patê|Pães',
  },
  {
    category: 'Bebidas',
    unit: 'mL',
    group: 'bebida',
    names:
      'Água|Água com gás|Refrigerante|Cola|Guaraná|Refrigerante de laranja|Refrigerante de limão|Suco|Suco de uva|Suco de laranja|Suco de maracujá|Chá gelado|Café|Chá|Leite|Achocolatado|Cerveja|Vinho tinto|Vinho branco|Espumante|Destilados|Coquetel sem álcool',
  },
  {
    category: 'Descartáveis',
    unit: 'un',
    group: 'manual',
    names:
      'Copos|Pratos|Talheres|Garfinhos|Colheres|Facas|Guardanapos|Canudos|Mexedores|Forminhas|Potes|Embalagens|Sacos de lixo|Palitos|Bandejas',
  },
  {
    category: 'Decoração',
    unit: 'un',
    group: 'manual',
    names:
      'Balões|Velas|Toalhas|Painéis|Lembrancinhas|Centros de mesa|Flores|Fitas|Topos de bolo|Tags|Bandeirolas|Letreiros|Confetes|Enfeites de mesa',
  },
  {
    category: 'Infraestrutura',
    unit: 'un',
    group: 'manual',
    names:
      'Mesas|Cadeiras|Caixas térmicas|Balcões|Tendas|Sousplats|Travessas|Jarras|Bandejas de serviço|Toalhas de mesa|Extensões|Caixas de som',
  },
];

const EXTRA_CATALOG_ITEMS: readonly Omit<CatalogEntry, 'key' | 'isAlcoholic'>[] = [
  { name: 'Gelo', category: 'Infraestrutura', unit: 'g', group: 'manual' },
  { name: 'Salgados', category: 'Salgados fritos', unit: 'un', group: 'salgados' },
  { name: 'Docinhos', category: 'Doces', unit: 'un', group: 'doces' },
  { name: 'Mini sanduíches', category: 'Lanches', unit: 'un', group: 'lanches' },
];

function buildCatalogKey(category: string, name: string): string {
  return `${normalizeSearchText(category)}:${normalizeSearchText(name)}`.replace(/\s+/g, '-');
}

export const CATALOG_ENTRIES: readonly CatalogEntry[] = [
  ...RAW_CATEGORIES.flatMap((cat) =>
    cat.names.split('|').map((name) => ({
      key: buildCatalogKey(cat.category, name),
      name,
      category: cat.category,
      unit: cat.unit,
      group: cat.group,
      isAlcoholic: ALCOHOLIC_ITEM_NAMES.has(name),
    })),
  ),
  ...EXTRA_CATALOG_ITEMS.map((item) => ({
    ...item,
    key: buildCatalogKey(item.category, item.name),
    isAlcoholic: ALCOHOLIC_ITEM_NAMES.has(item.name),
  })),
];

export const CATALOG_CATEGORIES: readonly string[] = [
  'Todos',
  ...Array.from(new Set(CATALOG_ENTRIES.map((entry) => entry.category))),
];

export function findCatalogEntryByName(name: string): CatalogEntry | undefined {
  return CATALOG_ENTRIES.find((entry) => entry.name === name);
}

export function searchCatalog(query: string, category = 'Todos'): readonly CatalogEntry[] {
  const normQuery = normalizeSearchText(query);
  return CATALOG_ENTRIES.filter((entry) => {
    if (category !== 'Todos' && entry.category !== category) {
      return false;
    }
    if (!normQuery) return true;
    return (
      normalizeSearchText(entry.name).includes(normQuery) ||
      normalizeSearchText(entry.category).includes(normQuery)
    );
  });
}
