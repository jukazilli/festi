import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Check, Trash2, X } from 'lucide-react';
import {
  CATALOG_CATEGORIES,
  DOMAIN_LIMITS,
  SERVICE_MODE_LABELS,
  SUGGESTION_SOURCES,
  applyContextualSuggestions,
  computeItemLedger,
  createEmptyPlan,
  createPlanItem,
  formatBaseQuantity,
  marginBpToPercentLabel,
  milliToInput,
  parseDecimalMilli,
  parseMarginBp,
  searchCatalog,
  toBaseQuantity,
  validateGuestCounts,
  type BaseUnit,
  type EventType,
  type PartyPlan,
  type PlanItem,
  type ServiceMode,
} from '../../domain/planning';
import { savePlanLocally, writeSessionHandoff } from '../../infrastructure/localDraftStore';
import { CollapsibleSection } from '../ui/CollapsibleSection';
import { ExportModal } from '../ui/ExportModal';
import { WizardShell } from '../ui/WizardShell';

const EVENT_TYPES: readonly EventType[] = [
  'Aniversário',
  'Chá de bebê',
  'Confraternização',
  'Churrasco',
  'Casamento',
  'Outro',
];

const STEP_LABELS = ['Convidados', 'Cardápio', 'Quantidades', 'Resultado'] as const;

const STEP_TITLES = [
  'Como será sua festa?',
  'O que você vai servir?',
  'Confira as quantidades por pessoa',
  'Seu resultado está pronto',
] as const;

type WizardStep = 0 | 1 | 2 | 3;
export type CalculatorEmbeddedView = 'catalog' | 'custom' | 'quantities';

interface PartyCalculatorAppProps {
  readonly embedded?: boolean;
  readonly embeddedView?: CalculatorEmbeddedView;
  readonly initialPlan?: PartyPlan;
  readonly controlledPlan?: PartyPlan;
  readonly onPlanChange?: (plan: PartyPlan) => void;
}

export function PartyCalculatorApp({
  embedded = false,
  embeddedView = 'catalog',
  initialPlan,
  controlledPlan,
  onPlanChange,
}: PartyCalculatorAppProps = {}) {
  const [internalPlan, setInternalPlan] = useState<PartyPlan>(
    () => initialPlan ?? createEmptyPlan({ adults: 10, kids: 0, serviceMode: 'no_main_meal' }),
  );
  const plan = controlledPlan ?? internalPlan;
  const setPlan = useCallback(
    (updater: PartyPlan | ((prev: PartyPlan) => PartyPlan)) => {
      const next = typeof updater === 'function' ? updater(plan) : updater;
      if (controlledPlan) {
        onPlanChange?.(next);
      } else {
        setInternalPlan(next);
        onPlanChange?.(next);
      }
    },
    [controlledPlan, onPlanChange, plan],
  );
  const [step, setStep] = useState<WizardStep>(embedded ? 1 : 0);
  const [adultsInput, setAdultsInput] = useState(String(initialPlan?.adults ?? 10));
  const [kidsInput, setKidsInput] = useState(String(initialPlan?.kids ?? 0));
  const [durationInput, setDurationInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('Todos');
  const [error, setError] = useState<string>('');
  const [toast, setToast] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState('Personalizado');
  const [customUnit, setCustomUnit] = useState<BaseUnit>('un');
  const [customError, setCustomError] = useState('');

  // Rascunhos textuais para etapa 3 (evita perda ao digitar "1," ou vazio)
  const [itemDrafts, setItemDrafts] = useState<
    Record<string, { adult: string; kid: string; manual: string; margin: string }>
  >({});

  const activeItems = useMemo(() => plan.items.filter((i) => !i.archived), [plan.items]);
  const customItems = useMemo(() => activeItems.filter((i) => i.manualItem), [activeItems]);
  const filteredCatalog = useMemo(
    () => searchCatalog(searchQuery, activeCategory),
    [searchQuery, activeCategory],
  );

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  }

  const syncDraftInputs = useCallback((nextPlan: PartyPlan) => {
    const nextDrafts: Record<
      string,
      { adult: string; kid: string; manual: string; margin: string }
    > = {};
    for (const item of nextPlan.items) {
      if (item.archived) continue;
      nextDrafts[item.id] = {
        adult: milliToInput(item.adultMilli),
        kid: milliToInput(item.kidMilli),
        manual: item.manualTotalBase === null ? '' : String(item.manualTotalBase),
        margin: marginBpToPercentLabel(item.marginBp).replace('%', ''),
      };
    }
    setItemDrafts(nextDrafts);
  }, []);

  useEffect(() => {
    if (embedded && embeddedView === 'quantities') {
      syncDraftInputs(plan);
    }
  }, [embedded, embeddedView, plan.items.length, syncDraftInputs]); // eslint-disable-line react-hooks/exhaustive-deps

  function validateAndApplyStep0(): boolean {
    const parsedAdults = Number(adultsInput.trim());
    const parsedKids = kidsInput.trim() === '' ? 0 : Number(kidsInput.trim());
    if (
      adultsInput.trim() === '' ||
      !Number.isFinite(parsedAdults) ||
      !Number.isFinite(parsedKids)
    ) {
      setError('Informe números inteiros válidos para adultos e crianças.');
      return false;
    }
    const validation = validateGuestCounts(parsedAdults, parsedKids);
    if (!validation.ok) {
      setError(validation.message);
      return false;
    }
    let durationMinutes: number | null = null;
    if (durationInput.trim() !== '') {
      const hours = Number(durationInput.trim().replace(',', '.'));
      if (!Number.isFinite(hours) || hours <= 0 || hours > 72) {
        setError('Informe uma duração válida entre 0,5 e 72 horas (ou deixe em branco).');
        return false;
      }
      durationMinutes = Math.round(hours * 60);
    }
    setPlan((prev) => ({
      ...prev,
      adults: validation.value.adults,
      kids: validation.value.kids,
      durationMinutes,
    }));
    setError('');
    setDirty(true);
    return true;
  }

  function toggleCatalogItem(name: string, category: string, unit: BaseUnit) {
    setError('');
    setDirty(true);
    const existing = plan.items.find((i) => i.name === name && !i.manualItem);
    let rawNext: PartyPlan;
    if (existing) {
      rawNext = {
        ...plan,
        items: plan.items.map((i) =>
          i.id === existing.id ? { ...i, archived: !existing.archived } : i,
        ),
      };
    } else {
      const nextCount = plan.items.filter((i) => !i.archived).length;
      if (nextCount >= DOMAIN_LIMITS.MAX_ITEMS) {
        setError(`Limite máximo de ${DOMAIN_LIMITS.MAX_ITEMS} itens ativos por plano atingido.`);
        return;
      }
      rawNext = {
        ...plan,
        items: [...plan.items, createPlanItem({ name, category, unit, manualItem: false })],
      };
    }
    // Replicação/redistribuição automática das quantidades sugeridas a cada item alterado
    const suggested = applyContextualSuggestions(rawNext, false);
    setPlan(suggested);
    syncDraftInputs(suggested);
  }

  function removeSelectedItem(itemId: string) {
    setDirty(true);
    const rawNext: PartyPlan = {
      ...plan,
      items: plan.items.map((i) => (i.id === itemId ? { ...i, archived: true } : i)),
    };
    const suggested = applyContextualSuggestions(rawNext, false);
    setPlan(suggested);
    syncDraftInputs(suggested);
  }

  function handleAddCustomItem() {
    const trimmed = customName.trim();
    if (!trimmed) {
      setCustomError('Escreva o nome do item.');
      return;
    }
    if (trimmed.length > DOMAIN_LIMITS.MAX_ITEM_NAME_LENGTH) {
      setCustomError(`Máximo de ${DOMAIN_LIMITS.MAX_ITEM_NAME_LENGTH} caracteres.`);
      return;
    }
    if (activeItems.length >= DOMAIN_LIMITS.MAX_ITEMS) {
      setCustomError(`Limite máximo de ${DOMAIN_LIMITS.MAX_ITEMS} itens atingido.`);
      return;
    }
    const created = createPlanItem({
      name: trimmed,
      category: customCategory.trim() || 'Personalizado',
      unit: customUnit,
      manualItem: true,
    });
    const nextPlan: PartyPlan = { ...plan, items: [...plan.items, created] };
    setPlan(nextPlan);
    syncDraftInputs(nextPlan);
    setCustomName('');
    setCustomError('');
    setShowCustomModal(false);
    setDirty(true);
    if (embedded) showToast('Item personalizado adicionado.');
  }

  function updateItemField(
    itemId: string,
    field: 'adult' | 'kid' | 'manual' | 'margin',
    rawValue: string,
  ) {
    setDirty(true);
    setItemDrafts((prev) => ({
      ...prev,
      [itemId]: {
        adult: prev[itemId]?.adult ?? '',
        kid: prev[itemId]?.kid ?? '',
        manual: prev[itemId]?.manual ?? '',
        margin: prev[itemId]?.margin ?? '0',
        [field]: rawValue,
      },
    }));

    setPlan((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== itemId) return item;
        if (field === 'adult') {
          const parsed = parseDecimalMilli(rawValue);
          return parsed.ok ? { ...item, adultMilli: parsed.value, suggested: false } : item;
        }
        if (field === 'kid') {
          const parsed = parseDecimalMilli(rawValue);
          return parsed.ok ? { ...item, kidMilli: parsed.value, suggested: false } : item;
        }
        if (field === 'manual') {
          const parsed = toBaseQuantity(rawValue, item.unit);
          return parsed.ok ? { ...item, manualTotalBase: parsed.value, suggested: false } : item;
        }
        const parsedMargin = parseMarginBp(rawValue);
        return parsedMargin.ok ? { ...item, marginBp: parsedMargin.value, suggested: false } : item;
      }),
    }));
  }

  function updateItemMode(itemId: string, mode: PlanItem['mode']) {
    setDirty(true);
    setPlan((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId ? { ...item, mode, suggested: false } : item,
      ),
    }));
  }

  function validateStep2(): boolean {
    for (const item of activeItems) {
      const draft = itemDrafts[item.id];
      if (item.mode === 'manual_total') {
        const parsed = toBaseQuantity(draft?.manual ?? '', item.unit);
        if (!parsed.ok) {
          setError(`${item.name}: ${parsed.message}`);
          return false;
        }
        if (parsed.value === null) {
          setError(`Informe a quantidade total de "${item.name}" (ou 0 se não for servir).`);
          return false;
        }
      } else {
        if (plan.adults > 0) {
          const parsedA = parseDecimalMilli(draft?.adult ?? '');
          if (!parsedA.ok) {
            setError(`${item.name} (adulto): ${parsedA.message}`);
            return false;
          }
          if (parsedA.value === null) {
            setError(`Preencha a quantidade por adulto de "${item.name}" (ou informe 0).`);
            return false;
          }
        }
        if (plan.kids > 0) {
          const parsedK = parseDecimalMilli(draft?.kid ?? '');
          if (!parsedK.ok) {
            setError(`${item.name} (criança): ${parsedK.message}`);
            return false;
          }
          if (parsedK.value === null) {
            setError(`Preencha a quantidade por criança de "${item.name}" (ou informe 0).`);
            return false;
          }
        }
        const parsedM = parseMarginBp(draft?.margin ?? '0');
        if (!parsedM.ok) {
          setError(`${item.name}: ${parsedM.message}`);
          return false;
        }
      }
    }
    setError('');
    return true;
  }

  function handleNext() {
    if (step === 0) {
      if (!validateAndApplyStep0()) return;
      setStep(1);
      return;
    }
    if (step === 1) {
      if (activeItems.length === 0) {
        setError('Selecione ao menos um item do catálogo ou adicione um item personalizado.');
        return;
      }
      const withSuggestions = applyContextualSuggestions(plan, false);
      setPlan(withSuggestions);
      syncDraftInputs(withSuggestions);
      setError('');
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!validateStep2()) return;
      setStep(3);
    }
  }

  function handleBack() {
    setError('');
    if (step > 0) {
      setStep((step - 1) as WizardStep);
    }
  }

  function handleSaveLocal() {
    const res = savePlanLocally(plan);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    setDirty(false);
    showToast('Planejamento salvo neste dispositivo.');
  }

  function handleOpenPlanner() {
    const cleanPlan: PartyPlan = {
      ...plan,
      items: plan.items.filter((i) => !i.archived),
    };
    const stored = writeSessionHandoff(cleanPlan);
    if (!stored) {
      setError(
        'Não foi possível transferir o plano automaticamente. Use Salvar neste dispositivo.',
      );
      return;
    }
    window.location.href = '/planejamento';
  }

  function handleCreateEventFromCalc() {
    const cleanPlan: PartyPlan = {
      ...plan,
      items: plan.items.filter((i) => !i.archived),
    };
    const stored = writeSessionHandoff(cleanPlan);
    if (!stored) {
      setError('Não foi possível transferir o cardápio. Use Salvar neste dispositivo.');
      return;
    }
    window.location.href = '/eventos?importDraft=1';
  }

  function handleExitClick() {
    if (dirty) {
      setShowExitModal(true);
      return;
    }
    window.location.href = '/';
  }

  const showCatalogView = embedded ? embeddedView === 'catalog' : step === 1;
  const showCustomView = embedded && embeddedView === 'custom';
  const showQuantitiesView = embedded ? embeddedView === 'quantities' : step === 2;

  const stepBody = (
    <div className="stack">
      {!embedded ? (
        <header className="r10-wizard-heading" style={{ marginBottom: '4px' }}>
          <h1>{STEP_TITLES[step]}</h1>
          <p>
            {step === 0 && 'Comece com a estimativa de pessoas. Você não precisa criar conta.'}
            {step === 1 &&
              'Pesquise e selecione os itens. As quantidades sugeridas são calculadas automaticamente.'}
            {step === 2 &&
              'Confira as sugestões distribuídas por categoria e ajuste conforme seu fornecedor.'}
            {step === 3 &&
              `${(plan.adults + plan.kids).toLocaleString('pt-BR')} convidados (${plan.adults} adultos · ${plan.kids} crianças) · estimativas editáveis.`}
          </p>
        </header>
      ) : (
        <header className="r10-wizard-heading" style={{ marginBottom: '4px' }}>
          <h1>
            {embeddedView === 'catalog' && 'Escolha os itens do cardápio'}
            {embeddedView === 'custom' && 'Itens personalizados'}
            {embeddedView === 'quantities' && 'Ajustar quantidades'}
          </h1>
          <p>
            {embeddedView === 'catalog' &&
              `Pesquise no catálogo para ${plan.adults} adulto(s) e ${plan.kids} criança(s). As sugestões são distribuídas automaticamente.`}
            {embeddedView === 'custom' &&
              'Adicione algo fora do catálogo (lembrancinhas, bolo temático, doces especiais). Se não precisar, basta continuar.'}
            {embeddedView === 'quantities' &&
              'As sugestões já foram aplicadas automaticamente. Ajuste qualquer valor que preferir.'}
          </p>
        </header>
      )}

      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}

      {!embedded && step === 0 && (
        <div className="stack">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="calc-adults">Adultos</label>
              <input
                id="calc-adults"
                type="number"
                inputMode="numeric"
                min={0}
                max={DOMAIN_LIMITS.MAX_GUESTS}
                value={adultsInput}
                onChange={(e) => {
                  setAdultsInput(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="calc-kids">Crianças</label>
              <input
                id="calc-kids"
                type="number"
                inputMode="numeric"
                min={0}
                max={DOMAIN_LIMITS.MAX_GUESTS}
                value={kidsInput}
                onChange={(e) => {
                  setKidsInput(e.target.value);
                  setDirty(true);
                }}
              />
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label htmlFor="calc-event-type">Tipo de evento</label>
              <select
                id="calc-event-type"
                value={plan.eventType}
                onChange={(e) => {
                  setPlan((prev) => ({ ...prev, eventType: e.target.value as EventType }));
                  setDirty(true);
                }}
              >
                {EVENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="calc-service-mode">Como será a alimentação?</label>
              <select
                id="calc-service-mode"
                value={plan.serviceMode}
                onChange={(e) => {
                  setPlan((prev) => ({ ...prev, serviceMode: e.target.value as ServiceMode }));
                  setDirty(true);
                }}
              >
                {(Object.keys(SERVICE_MODE_LABELS) as ServiceMode[]).map((mode) => (
                  <option key={mode} value={mode}>
                    {SERVICE_MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-grid--3 form-grid">
            <div className="field">
              <label htmlFor="calc-title">Nome da festa (opcional)</label>
              <input
                id="calc-title"
                type="text"
                maxLength={DOMAIN_LIMITS.MAX_TITLE_LENGTH}
                placeholder="Ex.: Aniversário da Sofia"
                value={plan.title}
                onChange={(e) => {
                  setPlan((prev) => ({ ...prev, title: e.target.value }));
                  setDirty(true);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="calc-date">Data (opcional)</label>
              <input
                id="calc-date"
                type="date"
                value={plan.eventDate ?? ''}
                onChange={(e) => {
                  setPlan((prev) => ({
                    ...prev,
                    eventDate: e.target.value ? e.target.value : null,
                  }));
                  setDirty(true);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="calc-duration">Duração em horas (opcional)</label>
              <input
                id="calc-duration"
                type="text"
                inputMode="decimal"
                placeholder="Ex.: 4"
                value={durationInput}
                onChange={(e) => {
                  setDurationInput(e.target.value);
                  setDirty(true);
                }}
              />
              <span className="field-hint">Apenas informativa nesta etapa.</span>
            </div>
          </div>
        </div>
      )}

      {showCatalogView && (
        <div className="stack">
          {!embedded && (
            <div className="alert alert--info row-between">
              <div>
                <strong>{(plan.adults + plan.kids).toLocaleString('pt-BR')} convidados</strong>
                <p className="small">
                  {plan.adults} adultos · {plan.kids} crianças ·{' '}
                  {SERVICE_MODE_LABELS[plan.serviceMode]}
                </p>
              </div>
              <button type="button" className="link-btn" onClick={() => setStep(0)}>
                Editar dados
              </button>
            </div>
          )}

          <div className="field">
            <label htmlFor="catalog-search">
              Buscar no catálogo ({filteredCatalog.length} itens)
            </label>
            <input
              id="catalog-search"
              type="search"
              placeholder="Buscar coxinha, bolo, refrigerante, copos..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="cat-chips" role="group" aria-label="Filtrar por categoria">
            {CATALOG_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                className="chip-btn"
                aria-pressed={activeCategory === category}
                onClick={() => setActiveCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>

          <div className="catalog-list" role="region" aria-label="Itens do catálogo">
            {filteredCatalog.length === 0 ? (
              <p style={{ padding: '20px', textAlign: 'center' }}>
                Nenhum item encontrado. Adicione um item personalizado abaixo.
              </p>
            ) : (
              filteredCatalog.map((entry) => {
                const selected = activeItems.some((i) => i.name === entry.name && !i.manualItem);
                return (
                  <div key={entry.key} className="catalog-row">
                    <div>
                      <strong>{entry.name}</strong>
                      <small>
                        {entry.category} · unidade base: {entry.unit}
                        {entry.isAlcoholic ? ' · preenchimento manual' : ''}
                      </small>
                    </div>
                    <button
                      type="button"
                      className={`btn btn--icon ${selected ? 'btn--mint' : ''}`}
                      aria-label={`${selected ? 'Remover' : 'Adicionar'} ${entry.name}`}
                      aria-pressed={selected}
                      onClick={() => toggleCatalogItem(entry.name, entry.category, entry.unit)}
                    >
                      {selected ? (
                        <Check size={18} aria-hidden="true" />
                      ) : (
                        <Plus size={18} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="stack" style={{ gap: '10px' }}>
            <div className="row-between">
              <h3>Meu cardápio ({activeItems.length})</h3>
              {!embedded && (
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  onClick={() => {
                    setCustomError('');
                    setShowCustomModal(true);
                  }}
                >
                  Adicionar item personalizado
                </button>
              )}
            </div>
            {activeItems.length === 0 ? (
              <p className="small">Selecione pelo menos um item acima para continuar.</p>
            ) : (
              <div className="selected-list">
                {activeItems.map((item) => (
                  <span key={item.id} className="selected-chip">
                    <span>{item.name}</span>
                    <button
                      type="button"
                      aria-label={`Remover ${item.name}`}
                      onClick={() => removeSelectedItem(item.id)}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {showCustomView && (
        <div className="stack">
          <div className="card stack" style={{ boxShadow: 'none' }}>
            {customError && (
              <div className="alert alert--error" role="alert">
                {customError}
              </div>
            )}
            <div className="field">
              <label htmlFor="custom-inline-name">Nome do item</label>
              <input
                id="custom-inline-name"
                type="text"
                maxLength={DOMAIN_LIMITS.MAX_ITEM_NAME_LENGTH}
                placeholder="Ex.: Lembrancinha personalizada"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="custom-inline-cat">Categoria</label>
                <input
                  id="custom-inline-cat"
                  type="text"
                  maxLength={DOMAIN_LIMITS.MAX_CATEGORY_LENGTH}
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="custom-inline-unit">Unidade base</label>
                <select
                  id="custom-inline-unit"
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value as BaseUnit)}
                >
                  <option value="un">Unidade (un)</option>
                  <option value="g">Gramas / kg (base g)</option>
                  <option value="mL">Mililitros / L (base mL)</option>
                </select>
              </div>
            </div>
            <div>
              <button type="button" className="btn btn--sm" onClick={handleAddCustomItem}>
                <Plus size={15} aria-hidden="true" />
                Adicionar item
              </button>
            </div>
          </div>

          <div className="card stack" style={{ boxShadow: 'none' }}>
            <h3>Adicionados nesta etapa ({customItems.length})</h3>
            {customItems.length === 0 ? (
              <p className="small">
                Nenhum item personalizado adicionado. Você pode continuar sem adicionar nenhum.
              </p>
            ) : (
              <div>
                {customItems.map((item) => (
                  <div key={item.id} className="list-row">
                    <div>
                      <strong>{item.name}</strong>
                      <small style={{ display: 'block' }}>
                        {item.category} · unidade base: {item.unit}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm btn--icon"
                      aria-label={`Remover ${item.name}`}
                      onClick={() => removeSelectedItem(item.id)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {showQuantitiesView && (
        <div className="stack">
          <div className="r10-info-strip">
            Estimativas iniciais editáveis aplicadas automaticamente. Itens manuais, descartáveis e
            alcoólicos ficam em branco. Fontes:{' '}
            {SUGGESTION_SOURCES.map((src, idx) => (
              <span key={src.id}>
                {idx > 0 ? ' · ' : ''}
                <a href={src.url} target="_blank" rel="noopener noreferrer">
                  {src.label}
                </a>
              </span>
            ))}
            .
          </div>

          {activeItems.length === 0 && (
            <div className="card" style={{ boxShadow: 'none' }}>
              <p className="small">
                Nenhum item selecionado ainda. Volte para <strong>Cardápio</strong> ou{' '}
                <strong>Personalizados</strong> para adicionar itens, ou continue para configurar o
                restante do evento.
              </p>
            </div>
          )}

          {activeItems.map((item) => {
            const draft = itemDrafts[item.id] ?? {
              adult: '',
              kid: '',
              manual: '',
              margin: '0',
            };
            const calc = computeItemLedger(item, plan.adults, plan.kids);

            return (
              <article
                key={item.id}
                className="card"
                style={{ padding: '16px', boxShadow: 'none' }}
              >
                <div className="row-between" style={{ marginBottom: '8px' }}>
                  <div>
                    <h3>{item.name}</h3>
                    <small>
                      {item.category}
                      {item.suggested && item.suggestionGroup
                        ? ` · sugestão distribuída (${item.suggestionGroup})`
                        : item.mode === 'manual_total'
                          ? ' · total manual'
                          : item.adultMilli === null && item.kidMilli === null
                            ? ' · sem sugestão validada — preencha manualmente'
                            : ' · editado manualmente'}
                    </small>
                  </div>
                  <strong style={{ color: 'var(--brand-dark)', fontSize: '18px' }}>
                    {calc.needBase !== null
                      ? formatBaseQuantity(calc.needBase, item.unit)
                      : 'Pendente'}
                  </strong>
                </div>

                {item.mode === 'manual_total' ? (
                  <div className="field">
                    <label htmlFor={`manual-${item.id}`}>Quantidade total ({item.unit})</label>
                    <input
                      id={`manual-${item.id}`}
                      type="text"
                      inputMode="decimal"
                      placeholder={`Ex.: 100 (${item.unit})`}
                      value={draft.manual}
                      onChange={(e) => updateItemField(item.id, 'manual', e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="form-grid">
                    {plan.adults > 0 && (
                      <div className="field">
                        <label htmlFor={`adult-${item.id}`}>Por adulto ({item.unit})</label>
                        <input
                          id={`adult-${item.id}`}
                          type="text"
                          inputMode="decimal"
                          placeholder="Ex.: 10"
                          value={draft.adult}
                          onChange={(e) => updateItemField(item.id, 'adult', e.target.value)}
                        />
                      </div>
                    )}
                    {plan.kids > 0 && (
                      <div className="field">
                        <label htmlFor={`kid-${item.id}`}>Por criança ({item.unit})</label>
                        <input
                          id={`kid-${item.id}`}
                          type="text"
                          inputMode="decimal"
                          placeholder="Ex.: 5"
                          value={draft.kid}
                          onChange={(e) => updateItemField(item.id, 'kid', e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                )}

                <CollapsibleSection label="Ajustes de cálculo" variant="inline">
                  <div className="form-grid">
                    <div className="field">
                      <label htmlFor={`mode-${item.id}`}>Modo de cálculo</label>
                      <select
                        id={`mode-${item.id}`}
                        value={item.mode}
                        onChange={(e) =>
                          updateItemMode(item.id, e.target.value as PlanItem['mode'])
                        }
                      >
                        <option value="per_guest">Por convidado</option>
                        <option value="manual_total">Total manual fixo</option>
                      </select>
                    </div>
                    {item.mode === 'per_guest' && (
                      <div className="field">
                        <label htmlFor={`margin-${item.id}`}>Margem de reserva (%)</label>
                        <input
                          id={`margin-${item.id}`}
                          type="text"
                          inputMode="decimal"
                          value={draft.margin}
                          onChange={(e) => updateItemField(item.id, 'margin', e.target.value)}
                        />
                        <span className="field-hint">Aplicada uma única vez (0% a 100%).</span>
                      </div>
                    )}
                  </div>
                </CollapsibleSection>
              </article>
            );
          })}
        </div>
      )}

      {!embedded && step === 3 && (
        <div className="stack">
          <div className="card" style={{ padding: '10px 18px', boxShadow: 'none' }}>
            {activeItems.map((item) => {
              const calc = computeItemLedger(item, plan.adults, plan.kids);
              return (
                <div key={item.id} className="list-row">
                  <div>
                    <strong>{item.name}</strong>
                    <small style={{ display: 'block' }}>{item.category}</small>
                  </div>
                  <strong style={{ color: 'var(--brand-dark)', fontSize: '17px' }}>
                    {calc.needBase !== null
                      ? formatBaseQuantity(calc.needBase, item.unit)
                      : 'Pendente'}
                  </strong>
                </div>
              );
            })}
          </div>

          <div className="alert alert--lav stack" style={{ gap: '12px' }}>
            <strong>
              {embedded ? 'Cardápio pronto para continuar' : 'Próximo passo recomendado'}
            </strong>
            <p className="small">
              Transforme estas quantidades em embalagens comerciais, registre compras e acompanhe o
              orçamento sem perder histórico.
            </p>
            <div className="actions-row">
              <button type="button" className="btn" onClick={handleOpenPlanner}>
                Gerar lista de compras e orçamento
              </button>
              <button type="button" className="btn btn--mint" onClick={handleCreateEventFromCalc}>
                Criar evento completo
              </button>
            </div>
            <div className="actions-row">
              <button type="button" className="link-btn" onClick={handleSaveLocal}>
                Salvar neste dispositivo
              </button>
              <button type="button" className="link-btn" onClick={() => setShowExport(true)}>
                Exportar lista
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const overlays = (
    <>
      {showCustomModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="custom-item-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCustomModal(false);
          }}
        >
          <div className="modal-panel">
            <h2 id="custom-item-title" style={{ fontSize: '22px' }}>
              Adicionar item personalizado
            </h2>
            {customError && (
              <div className="alert alert--error" role="alert">
                {customError}
              </div>
            )}
            <div className="field">
              <label htmlFor="custom-name">Nome do item</label>
              <input
                id="custom-name"
                type="text"
                maxLength={DOMAIN_LIMITS.MAX_ITEM_NAME_LENGTH}
                placeholder="Ex.: Lembrancinha personalizada"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="custom-cat">Categoria</label>
                <input
                  id="custom-cat"
                  type="text"
                  maxLength={DOMAIN_LIMITS.MAX_CATEGORY_LENGTH}
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="custom-unit">Unidade base</label>
                <select
                  id="custom-unit"
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value as BaseUnit)}
                >
                  <option value="un">Unidade (un)</option>
                  <option value="g">Gramas / kg (base g)</option>
                  <option value="mL">Mililitros / L (base mL)</option>
                </select>
              </div>
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setShowCustomModal(false)}
              >
                Cancelar
              </button>
              <button type="button" className="btn" onClick={handleAddCustomItem}>
                Adicionar
              </button>
            </div>
          </div>
        </div>
      )}

      {showExitModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowExitModal(false);
          }}
        >
          <div className="modal-panel">
            <h2 id="exit-modal-title" style={{ fontSize: '22px' }}>
              Sair sem salvar?
            </h2>
            <p>Você tem alterações não salvas neste dispositivo.</p>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setShowExitModal(false)}
              >
                Continuar editando
              </button>
              <button
                type="button"
                className="btn btn--mint"
                onClick={() => {
                  handleSaveLocal();
                  window.location.href = '/';
                }}
              >
                Salvar e sair
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => {
                  window.location.href = '/';
                }}
              >
                Descartar e sair
              </button>
            </div>
          </div>
        </div>
      )}

      {showExport && <ExportModal plan={plan} onClose={() => setShowExport(false)} />}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <>
        {stepBody}
        {overlays}
      </>
    );
  }

  return (
    <>
      <WizardShell
        ariaLabel="Calculadora de festa"
        steps={STEP_LABELS}
        currentStep={step}
        narrow
        canJumpToStep={(idx) => idx <= step}
        onStepClick={(idx) => {
          if (idx <= step) {
            setError('');
            setStep(idx as WizardStep);
          }
        }}
        backAction={
          step > 0 ? (
            <button type="button" className="btn btn--outline btn--sm" onClick={handleBack}>
              Voltar
            </button>
          ) : (
            <button type="button" className="btn btn--outline btn--sm" onClick={handleExitClick}>
              Sair
            </button>
          )
        }
        primaryAction={
          step < 3 ? (
            <button type="button" className="btn btn--sm" onClick={handleNext}>
              {step === 2 ? 'Ver meu resultado' : 'Continuar'}
            </button>
          ) : null
        }
      >
        {stepBody}
      </WizardShell>
      {overlays}
    </>
  );
}
