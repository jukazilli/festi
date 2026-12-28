import { useEffect, useMemo, useState } from 'react';
import {
  DOMAIN_LIMITS,
  SERVICE_MODE_LABELS,
  applyRevision,
  archiveOrRemoveItem,
  cancelAcquisition,
  centsToInput,
  computeBudgetSummary,
  computeRevisionDiff,
  createEmptyPlan,
  createId,
  createPlanItem,
  formatBaseQuantity,
  formatBrl,
  hasItemHistory,
  markAcquisitionReceived,
  parseBrlCents,
  registerAcquisition,
  restoreRevisionPremises,
  toBaseQuantity,
  validateGuestCounts,
  type Acquisition,
  type BaseUnit,
  type ExtraExpense,
  type PartyPlan,
  type PlanItem,
  type RevisionProposal,
  type ServiceMode,
} from '../../domain/planning';
import type { FestiEvent } from '../../domain/events';
import { evaluateRsvpSync, type FestiGuest } from '../../domain/invites';
import {
  createRemoteEvent,
  fetchAuthMe,
  getRemoteEvent,
  listRemoteEvents,
  listRemoteGuests,
  saveRemoteEventPlan,
} from '../../infrastructure/apiClient';
import { consumeSessionHandoff } from '../../infrastructure/localDraftStore';
import { AccountGateView } from '../auth/AccountGateView';
import { ExportModal } from '../ui/ExportModal';

type WorkspaceTab = 'summary' | 'shopping' | 'budget';
type ShoppingFilter = 'all' | 'missing' | 'covered';

interface PlannerWorkspaceAppProps {
  readonly initialTab?: WorkspaceTab;
  readonly embeddedEventId?: string;
}

export function PlannerWorkspaceApp({
  initialTab = 'summary',
  embeddedEventId,
}: PlannerWorkspaceAppProps) {
  const [plan, setPlan] = useState<PartyPlan>(() =>
    createEmptyPlan({ title: 'Minha festa', adults: 10, kids: 0 }),
  );
  const [authChecked, setAuthChecked] = useState(Boolean(embeddedEventId));
  const [authenticated, setAuthenticated] = useState(Boolean(embeddedEventId));
  const [accountEvents, setAccountEvents] = useState<readonly FestiEvent[]>([]);
  const [remoteEventId, setRemoteEventId] = useState<string | null>(null);
  const [remotePlanVersion, setRemotePlanVersion] = useState<number | null>(null);
  const [remoteSaving, setRemoteSaving] = useState(false);
  const [remoteConflict, setRemoteConflict] = useState<{
    message: string;
    serverPlan: PartyPlan;
    serverVersion: number;
  } | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [remoteGuests, setRemoteGuests] = useState<readonly FestiGuest[] | null>(null);
  const [pendingProposeConfirmed, setPendingProposeConfirmed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  const [filter, setFilter] = useState<ShoppingFilter>('all');
  const [toast, setToast] = useState('');
  const [globalError, setGlobalError] = useState('');
  const [showExport, setShowExport] = useState(false);

  // Modais de operação
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editPack, setEditPack] = useState('');
  const [editStock, setEditStock] = useState('');
  const [editQuote, setEditQuote] = useState('');
  const [editNeed, setEditNeed] = useState('');
  const [editError, setEditError] = useState('');

  const [buyItemId, setBuyItemId] = useState<string | null>(null);
  const [buyQty, setBuyQty] = useState('');
  const [buyTotal, setBuyTotal] = useState('');
  const [buyPaid, setBuyPaid] = useState('0');
  const [buyStatus, setBuyStatus] = useState<'ordered' | 'received'>('ordered');
  const [buyError, setBuyError] = useState('');

  const [detailsItemId, setDetailsItemId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<{ itemId: string; acq: Acquisition } | null>(
    null,
  );
  const [refundInput, setRefundInput] = useState('0');
  const [cancelError, setCancelError] = useState('');

  const [showAddItem, setShowAddItem] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Personalizado');
  const [newUnit, setNewUnit] = useState<BaseUnit>('un');
  const [newQty, setNewQty] = useState('');
  const [newPack, setNewPack] = useState('100');
  const [newQuote, setNewQuote] = useState('');
  const [newError, setNewError] = useState('');

  const [showExtraModal, setShowExtraModal] = useState(false);
  const [editingExtraId, setEditingExtraId] = useState<string | null>(null);
  const [extraName, setExtraName] = useState('');
  const [extraTotal, setExtraTotal] = useState('');
  const [extraPaid, setExtraPaid] = useState('0');
  const [extraError, setExtraError] = useState('');

  const [showTargetModal, setShowTargetModal] = useState(false);
  const [targetInput, setTargetInput] = useState('');
  const [targetError, setTargetError] = useState('');

  const [showReviseModal, setShowReviseModal] = useState(false);
  const [reviseAdults, setReviseAdults] = useState('10');
  const [reviseKids, setReviseKids] = useState('0');
  const [reviseService, setReviseService] = useState<ServiceMode>('no_main_meal');
  const [reviseError, setReviseError] = useState('');
  const [pendingOpId, setPendingOpId] = useState<string>('');

  const [undoRemoved, setUndoRemoved] = useState<{ item: PlanItem } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const eventId = embeddedEventId ?? params.get('eventId');
    const urlTab = params.get('tab');
    if (urlTab === 'shopping' || urlTab === 'budget' || urlTab === 'summary') {
      setTab(urlTab);
    }

    let active = true;

    async function loadStandalone() {
      const authRes = await fetchAuthMe();
      if (!active) return;
      if (!authRes.ok || !authRes.value.authenticated) {
        setAuthenticated(false);
        setAuthChecked(true);
        setHydrated(true);
        return;
      }
      setAuthenticated(true);
      setAuthChecked(true);

      if (eventId) {
        setRemoteEventId(eventId);
        const proposeConfirmed = params.get('proposeConfirmed') === '1';
        const [res, guestRes] = await Promise.all([
          getRemoteEvent(eventId),
          listRemoteGuests(eventId),
        ]);
        if (!active) return;
        if (!res.ok) {
          if (res.kind === 'unauthorized') {
            setSessionExpired(true);
            setGlobalError(
              'Sua sessão expirou. Entre novamente para carregar ou salvar este evento.',
            );
          } else {
            setGlobalError(res.message);
          }
          setHydrated(true);
          return;
        }
        setRemotePlanVersion(res.value.planVersion);
        if (guestRes.ok) {
          setRemoteGuests(guestRes.value.guests);
          if (proposeConfirmed) setPendingProposeConfirmed(true);
        }
        if (res.value.plan) {
          setPlan(res.value.plan);
        } else {
          setPlan(
            createEmptyPlan({
              id: res.value.event.id,
              title: res.value.event.title,
              eventType: res.value.event.eventType,
              eventDate: res.value.event.eventDate,
              adults: res.value.event.estimatedAdults,
              kids: res.value.event.estimatedKids,
            }),
          );
        }
        setHydrated(true);
        return;
      }

      const handoff = consumeSessionHandoff();
      if (handoff) {
        setPlan(handoff);
      }
      const evRes = await listRemoteEvents();
      if (!active) return;
      if (evRes.ok) {
        setAccountEvents(evRes.value.events);
      }
      setHydrated(true);
    }

    if (embeddedEventId) {
      setRemoteEventId(embeddedEventId);
      const proposeConfirmed = params.get('proposeConfirmed') === '1';
      Promise.all([getRemoteEvent(embeddedEventId), listRemoteGuests(embeddedEventId)]).then(
        ([res, guestRes]) => {
          if (!active) return;
          if (!res.ok) {
            if (res.kind === 'unauthorized') {
              setSessionExpired(true);
              setGlobalError(
                'Sua sessão expirou. Entre novamente para carregar ou salvar este evento.',
              );
            } else {
              setGlobalError(res.message);
            }
            setHydrated(true);
            return;
          }
          setRemotePlanVersion(res.value.planVersion);
          if (guestRes.ok) {
            setRemoteGuests(guestRes.value.guests);
            if (proposeConfirmed) setPendingProposeConfirmed(true);
          }
          if (res.value.plan) {
            setPlan(res.value.plan);
          } else {
            setPlan(
              createEmptyPlan({
                id: res.value.event.id,
                title: res.value.event.title,
                eventType: res.value.event.eventType,
                eventDate: res.value.event.eventDate,
                adults: res.value.event.estimatedAdults,
                kids: res.value.event.estimatedKids,
              }),
            );
          }
          setHydrated(true);
        },
      );
      return () => {
        active = false;
      };
    }

    void loadStandalone();
    return () => {
      active = false;
    };
  }, [embeddedEventId]);

  const summary = useMemo(() => computeBudgetSummary(plan), [plan]);
  const calcById = useMemo(
    () => new Map(summary.itemCalculations.map((c) => [c.itemId, c])),
    [summary.itemCalculations],
  );
  const activeItems = useMemo(() => plan.items.filter((i) => !i.archived), [plan.items]);
  const archivedItems = useMemo(() => plan.items.filter((i) => i.archived), [plan.items]);

  const filteredItems = useMemo(() => {
    return activeItems.filter((item) => {
      const calc = calcById.get(item.id);
      if (filter === 'missing') return (calc?.missingBase ?? 0) > 0;
      if (filter === 'covered') return calc?.needStatus === 'ready' && calc.missingBase === 0;
      return true;
    });
  }, [activeItems, calcById, filter]);

  const totalAcquisitions = useMemo(
    () => plan.items.reduce((acc, item) => acc + item.acquisitions.length, 0),
    [plan.items],
  );

  function showToast(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3400);
  }

  async function handleSaveRemote() {
    setGlobalError('');
    setRemoteConflict(null);
    setSessionExpired(false);
    setRemoteSaving(true);

    let targetEventId = remoteEventId;
    let targetVersion = remotePlanVersion;

    if (!targetEventId) {
      const createRes = await createRemoteEvent({
        kind: plan.eventType === 'Casamento' ? 'wedding' : 'party',
        title: plan.title.trim() || 'Minha festa',
        eventType: plan.eventType,
        eventDate: plan.eventDate,
        rsvpDeadline: null,
        location: '',
        estimatedAdults: plan.adults,
        estimatedKids: plan.kids,
        idempotencyKey: createId(),
      });
      if (!createRes.ok) {
        setRemoteSaving(false);
        if (createRes.kind === 'unauthorized') {
          setSessionExpired(true);
          setGlobalError('Sua sessão expirou. Exporte ou entre novamente para salvar.');
          return;
        }
        setGlobalError(createRes.message);
        return;
      }
      targetEventId = createRes.value.event.id;
      targetVersion = null;
      setRemoteEventId(targetEventId);
    }

    const result = await saveRemoteEventPlan(targetEventId, {
      expectedVersion: targetVersion,
      countSource: rsvpSync?.status === 'in_sync' ? 'confirmed' : 'estimated',
      plan,
    });
    setRemoteSaving(false);
    if (!result.ok) {
      if (result.kind === 'unauthorized') {
        setSessionExpired(true);
        setGlobalError('Sua sessão expirou. Exporte ou entre novamente para salvar.');
        return;
      }
      if (result.kind === 'conflict' && result.currentPlan && result.currentVersion !== undefined) {
        setRemoteConflict({
          message: result.message,
          serverPlan: result.currentPlan,
          serverVersion: result.currentVersion,
        });
        return;
      }
      setGlobalError(result.message);
      return;
    }
    setRemotePlanVersion(result.value.planVersion);
    setPlan(result.value.plan);
    if (!embeddedEventId && typeof window !== 'undefined') {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}?eventId=${encodeURIComponent(targetEventId)}`,
      );
    }
    showToast(`Salvo na conta Satortenet (plano v${result.value.planVersion}).`);
  }

  function openEditItem(item: PlanItem) {
    setEditingItemId(item.id);
    setEditPack(String(item.packSizeBase));
    setEditStock(String(item.stockBase));
    setEditQuote(centsToInput(item.quoteCents));
    setEditNeed(
      item.mode === 'manual_total' && item.manualTotalBase !== null
        ? String(item.manualTotalBase)
        : '',
    );
    setEditError('');
  }

  function handleSaveEditItem() {
    const item = plan.items.find((i) => i.id === editingItemId);
    if (!item) return;
    const packParsed = toBaseQuantity(editPack, item.unit);
    if (!packParsed.ok || packParsed.value === null || packParsed.value <= 0) {
      setEditError('A embalagem deve ser uma quantidade maior que zero.');
      return;
    }
    const stockParsed = toBaseQuantity(editStock || '0', item.unit);
    if (!stockParsed.ok || stockParsed.value === null) {
      setEditError('Informe um estoque prévio válido (ou 0).');
      return;
    }
    const quoteParsed = parseBrlCents(editQuote);
    if (!quoteParsed.ok) {
      setEditError(quoteParsed.message);
      return;
    }
    let nextManualTotal = item.manualTotalBase;
    if (item.mode === 'manual_total') {
      const needParsed = toBaseQuantity(editNeed, item.unit);
      if (!needParsed.ok || needParsed.value === null) {
        setEditError('Informe a quantidade necessária válida.');
        return;
      }
      nextManualTotal = needParsed.value;
    }

    const packVal = packParsed.value;
    const stockVal = stockParsed.value;
    setPlan((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === item.id
          ? {
              ...i,
              packSizeBase: packVal,
              stockBase: stockVal,
              quoteCents: quoteParsed.value,
              manualTotalBase: nextManualTotal,
            }
          : i,
      ),
    }));
    setEditingItemId(null);
    showToast('Item atualizado.');
  }

  function openBuyModal(item: PlanItem) {
    const calc = calcById.get(item.id);
    const defaultQty =
      calc && calc.packsToBuy > 0 ? calc.packsToBuy * item.packSizeBase : item.packSizeBase;
    setBuyItemId(item.id);
    setBuyQty(String(defaultQty));
    setBuyTotal(
      item.quoteCents !== null && calc && calc.packsToBuy > 0
        ? centsToInput(calc.packsToBuy * item.quoteCents)
        : '',
    );
    setBuyPaid('0');
    setBuyStatus('ordered');
    setBuyError('');
  }

  function handleSaveBuy() {
    const item = plan.items.find((i) => i.id === buyItemId);
    if (!item) return;
    const qtyParsed = toBaseQuantity(buyQty, item.unit);
    if (!qtyParsed.ok || qtyParsed.value === null || qtyParsed.value <= 0) {
      setBuyError('Informe uma quantidade comprada maior que zero.');
      return;
    }
    const totalParsed = parseBrlCents(buyTotal);
    if (!totalParsed.ok) {
      setBuyError(totalParsed.message);
      return;
    }
    const paidParsed = parseBrlCents(buyPaid || '0');
    if (!paidParsed.ok || paidParsed.value === null) {
      setBuyError('Informe um valor pago válido (ou 0).');
      return;
    }

    const res = registerAcquisition(item, {
      id: createId(),
      qtyBase: qtyParsed.value,
      totalCents: totalParsed.value,
      paidCents: paidParsed.value,
      status: buyStatus,
      date: new Date().toISOString().slice(0, 10),
      nowIso: new Date().toISOString(),
      existingPlanAcquisitionCount: totalAcquisitions,
    });
    if (!res.ok) {
      setBuyError(res.message);
      return;
    }
    setPlan((prev) => ({
      ...prev,
      items: prev.items.map((i) => (i.id === item.id ? res.value : i)),
    }));
    setBuyItemId(null);
    showToast(
      buyStatus === 'received' ? 'Compra registrada como recebida.' : 'Encomenda registrada.',
    );
  }

  function handleMarkReceived(itemId: string, acqId: string) {
    const item = plan.items.find((i) => i.id === itemId);
    if (!item) return;
    const res = markAcquisitionReceived(item, acqId, new Date().toISOString());
    if (!res.ok) {
      setGlobalError(res.message);
      return;
    }
    setPlan((prev) => ({
      ...prev,
      items: prev.items.map((i) => (i.id === itemId ? res.value : i)),
    }));
    showToast('Encomenda marcada como recebida sem duplicar quantidade.');
  }

  function handleConfirmCancel() {
    if (!cancelTarget) return;
    const item = plan.items.find((i) => i.id === cancelTarget.itemId);
    if (!item) return;
    const refundParsed = parseBrlCents(refundInput || '0');
    if (!refundParsed.ok || refundParsed.value === null) {
      setCancelError('Informe o valor efetivamente reembolsado (ou 0).');
      return;
    }
    const res = cancelAcquisition(
      item,
      cancelTarget.acq.id,
      refundParsed.value,
      new Date().toISOString(),
    );
    if (!res.ok) {
      setCancelError(res.message);
      return;
    }
    setPlan((prev) => ({
      ...prev,
      items: prev.items.map((i) => (i.id === item.id ? res.value : i)),
    }));
    setCancelTarget(null);
    setCancelError('');
    showToast('Compra cancelada. Saldo pago não reembolsado preservado.');
  }

  function handleRemoveOrArchive(itemId: string) {
    const target = plan.items.find((i) => i.id === itemId);
    if (!target) return;
    const result = archiveOrRemoveItem(plan, itemId);
    setPlan(result.plan);
    if (result.outcome === 'archived') {
      showToast('Item arquivado. Histórico de compras preservado no orçamento.');
    } else if (result.outcome === 'removed') {
      setUndoRemoved({ item: target });
      showToast(`"${target.name}" removido.`);
    }
  }

  function handleAddManualItem() {
    const trimmed = newName.trim();
    if (!trimmed) {
      setNewError('Informe o nome do item.');
      return;
    }
    const qtyParsed = toBaseQuantity(newQty, newUnit);
    if (!qtyParsed.ok || qtyParsed.value === null || qtyParsed.value <= 0) {
      setNewError('Informe a quantidade necessária maior que zero.');
      return;
    }
    const packParsed = toBaseQuantity(newPack, newUnit);
    if (!packParsed.ok || packParsed.value === null || packParsed.value <= 0) {
      setNewError('O tamanho da embalagem deve ser maior que zero.');
      return;
    }
    const quoteParsed = parseBrlCents(newQuote);
    if (!quoteParsed.ok) {
      setNewError(quoteParsed.message);
      return;
    }
    if (activeItems.length >= DOMAIN_LIMITS.MAX_ITEMS) {
      setNewError(`Limite máximo de ${DOMAIN_LIMITS.MAX_ITEMS} itens ativos atingido.`);
      return;
    }
    const created: PlanItem = {
      ...createPlanItem({
        name: trimmed,
        category: newCategory.trim() || 'Personalizado',
        unit: newUnit,
        manualItem: true,
        manualTotalBase: qtyParsed.value,
      }),
      packSizeBase: packParsed.value,
      quoteCents: quoteParsed.value,
    };
    setPlan((prev) => ({ ...prev, items: [...prev.items, created] }));
    setNewName('');
    setNewQty('');
    setNewQuote('');
    setNewError('');
    setShowAddItem(false);
    showToast('Item adicionado à lista.');
  }

  function openExtraModal(extra?: ExtraExpense) {
    setEditingExtraId(extra?.id ?? null);
    setExtraName(extra?.name ?? '');
    setExtraTotal(extra ? centsToInput(extra.totalCents) : '');
    setExtraPaid(extra ? centsToInput(extra.paidCents) : '0');
    setExtraError('');
    setShowExtraModal(true);
  }

  function handleSaveExtra() {
    const trimmed = extraName.trim();
    if (!trimmed) {
      setExtraError('Informe a descrição da despesa.');
      return;
    }
    const totalParsed = parseBrlCents(extraTotal);
    if (!totalParsed.ok) {
      setExtraError(totalParsed.message);
      return;
    }
    const paidParsed = parseBrlCents(extraPaid || '0');
    if (!paidParsed.ok || paidParsed.value === null) {
      setExtraError('Informe o valor pago válido.');
      return;
    }
    if (totalParsed.value !== null && paidParsed.value > totalParsed.value) {
      setExtraError('O valor pago não pode superar o valor total da despesa.');
      return;
    }
    const paidVal = paidParsed.value;
    setPlan((prev) => {
      if (editingExtraId) {
        return {
          ...prev,
          extras: prev.extras.map((ex) =>
            ex.id === editingExtraId
              ? {
                  ...ex,
                  name: trimmed,
                  totalCents: totalParsed.value,
                  paidCents: paidVal,
                }
              : ex,
          ),
        };
      }
      return {
        ...prev,
        extras: [
          ...prev.extras,
          {
            id: createId(),
            name: trimmed,
            totalCents: totalParsed.value,
            paidCents: paidVal,
          },
        ],
      };
    });
    setShowExtraModal(false);
    showToast('Despesa salva.');
  }

  function handleSaveTarget() {
    const parsed = parseBrlCents(targetInput);
    if (!parsed.ok) {
      setTargetError(parsed.message);
      return;
    }
    setPlan((prev) => ({ ...prev, targetBudgetCents: parsed.value }));
    setShowTargetModal(false);
    setTargetError('');
    showToast('Orçamento-alvo atualizado.');
  }

  function openReviseModal() {
    setReviseAdults(String(plan.adults));
    setReviseKids(String(plan.kids));
    setReviseService(plan.serviceMode);
    setReviseError('');
    setPendingOpId(createId());
    setShowReviseModal(true);
  }

  const reviseProposal: RevisionProposal | null = useMemo(() => {
    if (!showReviseModal) return null;
    const a = Number(reviseAdults);
    const k = reviseKids.trim() === '' ? 0 : Number(reviseKids);
    if (!validateGuestCounts(a, k).ok) return null;
    return {
      adults: a,
      kids: k,
      serviceMode: reviseService,
      reason: 'Revisão de convidados / formato de serviço',
      items: plan.items.map((item) => ({
        id: item.id,
        name: item.name,
        category: item.category,
        unit: item.unit,
        mode: item.mode,
        adultMilli: item.adultMilli,
        kidMilli: item.kidMilli,
        manualTotalBase: item.manualTotalBase,
        marginBp: item.marginBp,
        archived: item.archived,
        manualItem: item.manualItem,
        suggested: item.suggested,
        suggestionGroup: item.suggestionGroup,
        sourceRef: item.sourceRef,
      })),
    };
  }, [showReviseModal, reviseAdults, reviseKids, reviseService, plan.items]);

  const reviseDiff = useMemo(
    () => (reviseProposal ? computeRevisionDiff(plan, reviseProposal) : null),
    [plan, reviseProposal],
  );

  function handleApplyRevision() {
    if (!reviseProposal) {
      setReviseError('Informe números inteiros válidos (pelo menos 1 pessoa).');
      return;
    }
    const result = applyRevision(plan, reviseProposal, {
      baseVersion: plan.version,
      operationId: pendingOpId || createId(),
      nowIso: new Date().toISOString(),
    });
    if (!result.ok) {
      setReviseError(result.message);
      return;
    }
    setPlan(result.value);
    setShowReviseModal(false);
    showToast(`Revisão aplicada (v${result.value.version}). Compras e cotações preservadas.`);
  }

  function handleRestoreRevision(snapshotVersion: number) {
    const result = restoreRevisionPremises(plan, snapshotVersion, {
      operationId: createId(),
      nowIso: new Date().toISOString(),
    });
    if (!result.ok) {
      setGlobalError(result.message);
      return;
    }
    setPlan(result.value);
    showToast(`Premissas da v${snapshotVersion} restauradas (compras atuais mantidas).`);
  }

  const rsvpSync = useMemo(
    () => (remoteGuests ? evaluateRsvpSync(remoteGuests, plan.adults, plan.kids) : null),
    [remoteGuests, plan.adults, plan.kids],
  );

  useEffect(() => {
    if (!hydrated || !pendingProposeConfirmed || !rsvpSync) return;
    setPendingProposeConfirmed(false);
    if (rsvpSync.status === 'needs_revision') {
      setReviseAdults(String(rsvpSync.proposedAdults));
      setReviseKids(String(rsvpSync.proposedKids));
      setReviseService(plan.serviceMode);
      setReviseError('');
      setPendingOpId(createId());
      setShowReviseModal(true);
    }
  }, [hydrated, pendingProposeConfirmed, rsvpSync, plan.serviceMode]);

  function openReviseWithConfirmed() {
    if (!rsvpSync || rsvpSync.status !== 'needs_revision') return;
    setReviseAdults(String(rsvpSync.proposedAdults));
    setReviseKids(String(rsvpSync.proposedKids));
    setReviseService(plan.serviceMode);
    setReviseError('');
    setPendingOpId(createId());
    setShowReviseModal(true);
  }

  const editingItem = plan.items.find((i) => i.id === editingItemId) ?? null;
  const buyItem = plan.items.find((i) => i.id === buyItemId) ?? null;
  const detailsItem = plan.items.find((i) => i.id === detailsItemId) ?? null;

  if (!hydrated || !authChecked) {
    return embeddedEventId ? (
      <div className="card">
        <p>Carregando planejamento...</p>
      </div>
    ) : (
      <section className="app-shell">
        <div className="card">
          <p>Carregando planejamento...</p>
        </div>
      </section>
    );
  }

  if (!embeddedEventId && !authenticated) {
    const returnTo =
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/planejamento';
    return <AccountGateView standalone={false} returnTo={returnTo} />;
  }

  const Wrapper = embeddedEventId ? 'div' : 'section';
  const wrapperClass = embeddedEventId ? 'stack' : 'app-shell';

  return (
    <Wrapper className={wrapperClass} aria-label="Planejamento de festa">
      {!embeddedEventId ? (
        <header className="app-head">
          <div>
            <h1 style={{ fontSize: 'clamp(26px, 3.6vw, 38px)' }}>
              {plan.title.trim() || 'Minha festa'}
            </h1>
            <p>
              {(plan.adults + plan.kids).toLocaleString('pt-BR')} convidados ({plan.adults} adultos
              · {plan.kids} crianças) · v{plan.version}
              {plan.eventDate ? ` · ${plan.eventDate.split('-').reverse().join('/')}` : ''}
            </p>
          </div>
          <div className="actions-row no-print">
            <button type="button" className="btn btn--secondary btn--sm" onClick={openReviseModal}>
              Revisar planejamento
            </button>
            <button
              type="button"
              className="btn btn--mint btn--sm"
              disabled={remoteSaving}
              onClick={handleSaveRemote}
            >
              {remoteSaving ? 'Salvando...' : 'Salvar na conta'}
            </button>
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => setShowExport(true)}
            >
              Exportar
            </button>
          </div>
        </header>
      ) : (
        <div className="stack" style={{ gap: '10px' }}>
          <div className="r10-wizard-heading" style={{ marginBottom: 0 }}>
            <h1>Compras e orçamento</h1>
            <p>Ajuste embalagens, registre encomendas e acompanhe o custo do evento.</p>
          </div>
          <div className="r10-workspace-meta no-print">
            <span className="pill pill--lav">
              {(plan.adults + plan.kids).toLocaleString('pt-BR')} convidados ({plan.adults} adultos
              · {plan.kids} crianças) · v{plan.version}
            </span>
            <div className="actions-row">
              <button
                type="button"
                className="btn btn--outline btn--sm"
                disabled={remoteSaving}
                onClick={handleSaveRemote}
              >
                {remoteSaving ? 'Salvando...' : 'Salvar alterações'}
              </button>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={() => setShowExport(true)}
              >
                Exportar
              </button>
            </div>
          </div>
        </div>
      )}

      {!embeddedEventId && !remoteEventId && accountEvents.length > 0 && (
        <div className="alert alert--lav row-between no-print" style={{ marginBottom: '16px' }}>
          <span>
            Quer editar um evento já salvo na sua conta ou prefere o{' '}
            <a href="/eventos?novo=1">planejador passo a passo</a>?
          </span>
          <select
            aria-label="Abrir evento existente"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                window.location.href = `${window.location.pathname}?eventId=${encodeURIComponent(e.target.value)}`;
              }
            }}
            style={{ maxWidth: '240px' }}
          >
            <option value="">Escolher evento...</option>
            {accountEvents.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {remoteEventId && !embeddedEventId && (
        <div className="row-between" style={{ marginBottom: '12px' }}>
          <a className="link-btn" href={`/eventos?id=${encodeURIComponent(remoteEventId)}`}>
            Voltar ao evento
          </a>
          <span className="pill pill--lav">
            {remotePlanVersion
              ? `Sincronizado · plano v${remotePlanVersion}`
              : 'Novo cardápio do evento'}
          </span>
        </div>
      )}

      {remoteEventId && rsvpSync?.status === 'blocked_unknown' && (
        <div
          className="alert alert--warn row-between no-print"
          role="status"
          style={{ marginBottom: '16px' }}
        >
          <span>
            Há <strong>{rsvpSync.summary.confirmedUnknown}</strong> confirmado(s) sem classificação
            (adulto ou criança). Classifique na lista de convidados antes de atualizar o cálculo.
          </span>
          <a
            className="btn btn--outline btn--sm"
            href={`/eventos?id=${encodeURIComponent(remoteEventId)}&tab=guests`}
          >
            Classificar convidados
          </a>
        </div>
      )}

      {remoteEventId && rsvpSync?.status === 'needs_revision' && (
        <div
          className="alert alert--lav row-between no-print"
          role="status"
          style={{ marginBottom: '16px' }}
        >
          <span>
            Confirmações atualizadas: <strong>{rsvpSync.proposedAdults}</strong> adulto(s) e{' '}
            <strong>{rsvpSync.proposedKids}</strong> criança(s) confirmados.
          </span>
          <button type="button" className="btn btn--sm" onClick={openReviseWithConfirmed}>
            Revisar planejamento com confirmados
          </button>
        </div>
      )}

      {sessionExpired && (
        <div
          className="alert alert--warn row-between no-print"
          role="alert"
          style={{ marginBottom: '16px' }}
        >
          <span>Sessão expirada. Exporte uma cópia ou entre novamente para salvar na conta.</span>
          <div className="actions-row">
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => setShowExport(true)}
            >
              Exportar
            </button>
            <a
              className="btn btn--sm"
              href={`/entrar?returnTo=${encodeURIComponent(
                remoteEventId ? `/planejamento?eventId=${remoteEventId}` : '/eventos',
              )}`}
            >
              Entrar novamente
            </a>
          </div>
        </div>
      )}

      {remoteConflict && (
        <div
          className="alert alert--warn stack no-print"
          role="alert"
          style={{ marginBottom: '16px', gap: '10px' }}
        >
          <strong>Conflito de versão detectado (v{remoteConflict.serverVersion} na nuvem)</strong>
          <p className="small">{remoteConflict.message}</p>
          <div className="actions-row">
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => {
                setPlan(remoteConflict.serverPlan);
                setRemotePlanVersion(remoteConflict.serverVersion);
                setRemoteConflict(null);
                showToast('Versão mais recente carregada da conta.');
              }}
            >
              Carregar versão da conta
            </button>
            <button type="button" className="btn btn--sm" onClick={() => setShowExport(true)}>
              Exportar lista atual
            </button>
          </div>
        </div>
      )}

      {globalError && (
        <div className="alert alert--error" role="alert" style={{ marginBottom: '16px' }}>
          {globalError}
        </div>
      )}

      {undoRemoved && (
        <div
          className="alert alert--lav row-between no-print"
          role="status"
          style={{ marginBottom: '16px' }}
        >
          <span>Item &ldquo;{undoRemoved.item.name}&rdquo; removido.</span>
          <div className="actions-row">
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => {
                setPlan((prev) => ({ ...prev, items: [...prev.items, undoRemoved.item] }));
                setUndoRemoved(null);
              }}
            >
              Desfazer
            </button>
            <button type="button" className="link-btn" onClick={() => setUndoRemoved(null)}>
              Dispensar
            </button>
          </div>
        </div>
      )}

      <nav className="tabs no-print" role="tablist" aria-label="Seções do planejamento">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'summary'}
          className="tab-btn"
          onClick={() => setTab('summary')}
        >
          Resumo
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'shopping'}
          className="tab-btn"
          onClick={() => setTab('shopping')}
        >
          Compras ({activeItems.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'budget'}
          className="tab-btn"
          onClick={() => setTab('budget')}
        >
          Orçamento
        </button>
      </nav>

      {tab === 'summary' && (
        <div className="stack">
          <div className="kpi-grid">
            <div className="kpi-card">
              <small>Convidados considerados</small>
              <strong>{plan.adults + plan.kids}</strong>
            </div>
            <div className="kpi-card kpi-card--mint">
              <small>Já pago</small>
              <strong>{formatBrl(summary.paidCents)}</strong>
            </div>
            <div className={`kpi-card ${summary.unknownCostCount > 0 ? 'kpi-card--warn' : ''}`}>
              <small>
                {summary.unknownCostCount > 0 ? 'Restante conhecido' : 'Restante estimado'}
              </small>
              <strong>{formatBrl(summary.knownRemainingCents)}</strong>
            </div>
            <div className="kpi-card">
              <small>
                {summary.unknownCostCount > 0 ? 'Subtotal conhecido' : 'Total estimado'}
              </small>
              <strong>{formatBrl(summary.knownTotalCents)}</strong>
            </div>
          </div>

          {summary.unknownCostCount > 0 && (
            <div className="alert alert--warn" role="status">
              <strong>
                Subtotal conhecido · faltam {summary.unknownCostCount} cotação(ões)/valor(es)
              </strong>
              <p className="small">
                Não consideramos itens sem preço como R$ 0,00. Preencha as cotações na aba Compras
                ou os valores em Orçamento para ver o total completo.
              </p>
            </div>
          )}

          {activeItems.length === 0 ? (
            <div className="card stack" style={{ alignItems: 'flex-start' }}>
              <h2>Nenhum item ainda</h2>
              <p>Use a calculadora para sugestões rápidas ou adicione itens manualmente.</p>
              <div className="actions-row">
                <a className="btn" href="/calculadora-de-festa">
                  Abrir calculadora
                </a>
                <button
                  type="button"
                  className="btn btn--outline"
                  onClick={() => {
                    setTab('shopping');
                    setShowAddItem(true);
                  }}
                >
                  Adicionar item manual
                </button>
              </div>
            </div>
          ) : (
            <div className="card stack">
              <div className="row-between">
                <h2>Próximas compras</h2>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => setTab('shopping')}
                >
                  Ver lista completa
                </button>
              </div>
              {activeItems.slice(0, 6).map((item) => {
                const calc = calcById.get(item.id);
                return (
                  <div key={item.id} className="list-row">
                    <div>
                      <strong>{item.name}</strong>
                      <small style={{ display: 'block' }}>
                        Necessidade:{' '}
                        {calc?.needBase !== null && calc?.needBase !== undefined
                          ? formatBaseQuantity(calc.needBase, item.unit)
                          : 'Pendente'}
                      </small>
                    </div>
                    <span
                      className={`pill ${
                        calc?.missingBase === 0 && calc.needStatus === 'ready' ? '' : 'pill--warn'
                      }`}
                    >
                      {calc?.needStatus === 'pending_premise'
                        ? 'Premissa pendente'
                        : calc?.missingBase === 0
                          ? 'Coberto'
                          : `Comprar ${calc?.packsToBuy ?? 0} emb.`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {plan.revisions.length > 0 && (
            <div className="card stack">
              <h2>Histórico de revisões</h2>
              {plan.revisions
                .slice()
                .reverse()
                .map((rev) => (
                  <div key={`${rev.version}-${rev.createdAt}`} className="list-row">
                    <div>
                      <strong>
                        Versão v{rev.version} · {rev.adults} adultos · {rev.kids} crianças
                      </strong>
                      <small style={{ display: 'block' }}>{rev.reason}</small>
                    </div>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() => handleRestoreRevision(rev.version)}
                    >
                      Restaurar premissas
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {tab === 'shopping' && (
        <div className="stack">
          <div className="row-between no-print">
            <div className="cat-chips" role="group" aria-label="Filtrar itens de compra">
              <button
                type="button"
                className="chip-btn"
                aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}
              >
                Tudo ({activeItems.length})
              </button>
              <button
                type="button"
                className="chip-btn"
                aria-pressed={filter === 'missing'}
                onClick={() => setFilter('missing')}
              >
                Falta comprar
              </button>
              <button
                type="button"
                className="chip-btn"
                aria-pressed={filter === 'covered'}
                onClick={() => setFilter('covered')}
              >
                Garantido
              </button>
            </div>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => {
                setNewError('');
                setShowAddItem(true);
              }}
            >
              Adicionar item
            </button>
          </div>

          {filteredItems.length === 0 ? (
            <div className="card stack" style={{ alignItems: 'flex-start' }}>
              <p>Nenhum item nesta visualização.</p>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={() => setShowAddItem(true)}
              >
                Adicionar item manual
              </button>
            </div>
          ) : (
            filteredItems.map((item) => {
              const calc = calcById.get(item.id);
              const covered = calc?.needStatus === 'ready' && calc.missingBase === 0;
              return (
                <article key={item.id} className="card item-card">
                  <div className="row-between">
                    <div>
                      <h3>{item.name}</h3>
                      <small>
                        {item.category} · embalagem de{' '}
                        {formatBaseQuantity(item.packSizeBase, item.unit)}
                        {item.quoteCents !== null
                          ? ` · cotação ${formatBrl(item.quoteCents)}`
                          : ' · sem cotação'}
                      </small>
                    </div>
                    <span
                      className={`pill ${covered ? '' : calc?.hasUnknownQuote ? 'pill--warn' : 'pill--lav'}`}
                    >
                      {calc?.needStatus === 'pending_premise'
                        ? 'Premissa pendente'
                        : covered
                          ? 'Coberto'
                          : `${calc?.packsToBuy ?? 0} emb. faltando`}
                    </span>
                  </div>

                  <div className="item-card__metrics">
                    <div>
                      <small>Necessidade</small>
                      <strong>
                        {calc?.needBase !== null && calc?.needBase !== undefined
                          ? formatBaseQuantity(calc.needBase, item.unit)
                          : '—'}
                      </strong>
                    </div>
                    <div>
                      <small>Estoque + garantido</small>
                      <strong>{formatBaseQuantity(calc?.coverageBase ?? 0, item.unit)}</strong>
                    </div>
                    <div>
                      <small>Falta / sobra proj.</small>
                      <strong>
                        {calc && calc.missingBase > 0
                          ? `-${formatBaseQuantity(calc.missingBase, item.unit)}`
                          : `+${formatBaseQuantity(calc?.surplusBase ?? 0, item.unit)}`}
                      </strong>
                    </div>
                    <div>
                      <small>Estimativa nova compra</small>
                      <strong>
                        {calc?.packsToBuy === 0
                          ? 'R$ 0,00'
                          : calc?.estimatedNewPurchaseCents === null ||
                              calc?.estimatedNewPurchaseCents === undefined
                            ? 'Sem cotação'
                            : formatBrl(calc.estimatedNewPurchaseCents)}
                      </strong>
                    </div>
                  </div>

                  <div className="actions-row no-print">
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => openBuyModal(item)}
                    >
                      Registrar compra
                    </button>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() => openEditItem(item)}
                    >
                      Editar item
                    </button>
                    {item.acquisitions.length > 0 && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => setDetailsItemId(item.id)}
                      >
                        Compras ({item.acquisitions.length})
                      </button>
                    )}
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => handleRemoveOrArchive(item.id)}
                    >
                      {hasItemHistory(item) ? 'Arquivar' : 'Remover'}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {tab === 'budget' && (
        <div className="stack">
          <div className="kpi-grid">
            <div className="kpi-card kpi-card--mint">
              <small>Já pago</small>
              <strong>{formatBrl(summary.paidCents)}</strong>
            </div>
            <div className="kpi-card">
              <small>Compromissos (conhecidos)</small>
              <strong>{formatBrl(summary.knownCommitmentsRemainingCents)}</strong>
            </div>
            <div className="kpi-card">
              <small>Estimativa novas compras</small>
              <strong>{formatBrl(summary.knownEstimatedNewPurchasesCents)}</strong>
            </div>
            <div className={`kpi-card ${summary.unknownCostCount > 0 ? 'kpi-card--warn' : ''}`}>
              <small>
                {summary.unknownCostCount > 0 ? 'Subtotal conhecido' : 'Total estimado'}
              </small>
              <strong>{formatBrl(summary.knownTotalCents)}</strong>
            </div>
          </div>

          {summary.unknownCostCount > 0 && (
            <div className="alert alert--warn" role="status">
              <strong>
                Subtotal conhecido · faltam {summary.unknownCostCount} cotação(ões)/valor(es)
              </strong>
              <p className="small">
                Itens sem cotação: {summary.missingQuoteItemIds.length} · encomendas sem preço:{' '}
                {summary.unknownOrderCount} · extras sem valor: {summary.unknownExtraCount}.
              </p>
            </div>
          )}

          <div className="card row-between">
            <div>
              <h2>Orçamento-alvo</h2>
              <p>
                {plan.targetBudgetCents === null
                  ? 'Nenhum limite definido.'
                  : `Limite: ${formatBrl(plan.targetBudgetCents)} · ${
                      summary.targetStatus === 'exceeds'
                        ? `acima do limite em ${formatBrl(Math.abs(summary.targetDeltaCents ?? 0))}`
                        : summary.targetStatus === 'incomplete_under'
                          ? 'subtotal parcial abaixo do limite (faltam preços)'
                          : `folga estimada de ${formatBrl(summary.targetDeltaCents ?? 0)}`
                    }`}
              </p>
            </div>
            <button
              type="button"
              className="btn btn--outline btn--sm"
              onClick={() => {
                setTargetInput(centsToInput(plan.targetBudgetCents));
                setTargetError('');
                setShowTargetModal(true);
              }}
            >
              Definir limite
            </button>
          </div>

          <div className="card stack">
            <div className="row-between">
              <h2>Despesas extras</h2>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => openExtraModal()}
              >
                Adicionar despesa
              </button>
            </div>
            {plan.extras.length === 0 ? (
              <p className="small">Nenhuma despesa extra cadastrada (decoração, frete, taxa).</p>
            ) : (
              plan.extras.map((extra) => (
                <div key={extra.id} className="list-row">
                  <div>
                    <strong>{extra.name}</strong>
                    <small style={{ display: 'block' }}>
                      Total: {extra.totalCents === null ? 'A definir' : formatBrl(extra.totalCents)}{' '}
                      · Pago: {formatBrl(extra.paidCents)}
                    </small>
                  </div>
                  <div className="actions-row">
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() => openExtraModal(extra)}
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() =>
                        setPlan((prev) => ({
                          ...prev,
                          extras: prev.extras.filter((x) => x.id !== extra.id),
                        }))
                      }
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {archivedItems.length > 0 && (
            <div className="card stack">
              <h2>Itens arquivados (custos preservados)</h2>
              {archivedItems.map((item) => {
                const calc = calcById.get(item.id);
                return (
                  <div key={item.id} className="list-row">
                    <div>
                      <strong>{item.name}</strong>
                      <small style={{ display: 'block' }}>
                        Pago: {formatBrl(calc?.paidCents ?? 0)} · compromissos conhecidos:{' '}
                        {formatBrl(calc?.knownCommitmentsRemainingCents ?? 0)}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={() =>
                        setPlan((prev) => ({
                          ...prev,
                          items: prev.items.map((i) =>
                            i.id === item.id ? { ...i, archived: false } : i,
                          ),
                        }))
                      }
                    >
                      Reativar
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Editar item */}
      {editingItem && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-item-title"
        >
          <div className="modal-panel">
            <h2 id="edit-item-title" style={{ fontSize: '22px' }}>
              Editar {editingItem.name}
            </h2>
            {editError && (
              <div className="alert alert--error" role="alert">
                {editError}
              </div>
            )}
            <div className="form-grid">
              <div className="field">
                <label htmlFor="edit-pack">Embalagem comercial ({editingItem.unit})</label>
                <input
                  id="edit-pack"
                  type="text"
                  inputMode="decimal"
                  value={editPack}
                  onChange={(e) => setEditPack(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="edit-stock">Estoque prévio ({editingItem.unit})</label>
                <input
                  id="edit-stock"
                  type="text"
                  inputMode="decimal"
                  value={editStock}
                  onChange={(e) => setEditStock(e.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="edit-quote">Cotação por embalagem (R$)</label>
              <input
                id="edit-quote"
                type="text"
                inputMode="decimal"
                placeholder="Deixe vazio se ainda não cotou"
                value={editQuote}
                onChange={(e) => setEditQuote(e.target.value)}
              />
              <span className="field-hint">
                Use 0 se for doação/gratuito confirmado. Alterar cotação não muda compras antigas.
              </span>
            </div>
            {editingItem.mode === 'manual_total' && (
              <div className="field">
                <label htmlFor="edit-need">Necessidade total manual ({editingItem.unit})</label>
                <input
                  id="edit-need"
                  type="text"
                  inputMode="decimal"
                  value={editNeed}
                  onChange={(e) => setEditNeed(e.target.value)}
                />
              </div>
            )}
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setEditingItemId(null)}
              >
                Cancelar
              </button>
              <button type="button" className="btn" onClick={handleSaveEditItem}>
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Registrar compra */}
      {buyItem && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="buy-title">
          <div className="modal-panel">
            <h2 id="buy-title" style={{ fontSize: '22px' }}>
              Registrar compra · {buyItem.name}
            </h2>
            {buyError && (
              <div className="alert alert--error" role="alert">
                {buyError}
              </div>
            )}
            <div className="form-grid">
              <div className="field">
                <label htmlFor="buy-qty">Quantidade ({buyItem.unit})</label>
                <input
                  id="buy-qty"
                  type="text"
                  inputMode="decimal"
                  value={buyQty}
                  onChange={(e) => setBuyQty(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="buy-status">Situação</label>
                <select
                  id="buy-status"
                  value={buyStatus}
                  onChange={(e) => setBuyStatus(e.target.value as 'ordered' | 'received')}
                >
                  <option value="ordered">Encomendada</option>
                  <option value="received">Recebida</option>
                </select>
              </div>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="buy-total">Valor total acordado (R$)</label>
                <input
                  id="buy-total"
                  type="text"
                  inputMode="decimal"
                  placeholder="Opcional se sem preço ainda"
                  value={buyTotal}
                  onChange={(e) => setBuyTotal(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="buy-paid">Valor já pago (R$)</label>
                <input
                  id="buy-paid"
                  type="text"
                  inputMode="decimal"
                  value={buyPaid}
                  onChange={(e) => setBuyPaid(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn btn--outline" onClick={() => setBuyItemId(null)}>
                Cancelar
              </button>
              <button type="button" className="btn" onClick={handleSaveBuy}>
                Registrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Detalhes / histórico de compras */}
      {detailsItem && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="details-title"
        >
          <div className="modal-panel">
            <div className="row-between">
              <h2 id="details-title" style={{ fontSize: '22px' }}>
                Compras · {detailsItem.name}
              </h2>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={() => setDetailsItemId(null)}
              >
                Fechar
              </button>
            </div>
            {detailsItem.acquisitions.map((acq) => (
              <div key={acq.id} className="list-row">
                <div>
                  <strong>
                    {formatBaseQuantity(acq.qtyBase, detailsItem.unit)} ·{' '}
                    {acq.status === 'ordered'
                      ? 'Encomendada'
                      : acq.status === 'received'
                        ? 'Recebida'
                        : 'Cancelada'}
                  </strong>
                  <small style={{ display: 'block' }}>
                    Total: {acq.totalCents === null ? 'Sem preço' : formatBrl(acq.totalCents)} ·
                    Pago: {formatBrl(acq.paidCents)}
                  </small>
                </div>
                {acq.status !== 'cancelled' && (
                  <div className="actions-row">
                    {acq.status === 'ordered' && (
                      <button
                        type="button"
                        className="btn btn--mint btn--sm"
                        onClick={() => handleMarkReceived(detailsItem.id, acq.id)}
                      >
                        Marcar recebida
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn--danger btn--sm"
                      onClick={() => {
                        setRefundInput('0');
                        setCancelError('');
                        setCancelTarget({ itemId: detailsItem.id, acq });
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Cancelar compra com estorno */}
      {cancelTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-buy-title"
        >
          <div className="modal-panel">
            <h2 id="cancel-buy-title" style={{ fontSize: '22px' }}>
              Cancelar compra
            </h2>
            <p className="small">
              A quantidade deixará de contar como garantida. O valor pago (
              {formatBrl(cancelTarget.acq.paidCents)}) permanece no orçamento, salvo reembolso
              efetivamente confirmado.
            </p>
            {cancelError && (
              <div className="alert alert--error" role="alert">
                {cancelError}
              </div>
            )}
            <div className="field">
              <label htmlFor="refund-val">Valor reembolsado confirmado (R$)</label>
              <input
                id="refund-val"
                type="text"
                inputMode="decimal"
                value={refundInput}
                onChange={(e) => setRefundInput(e.target.value)}
              />
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setCancelTarget(null)}
              >
                Voltar
              </button>
              <button type="button" className="btn btn--danger" onClick={handleConfirmCancel}>
                Confirmar cancelamento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Adicionar item manual */}
      {showAddItem && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-item-title"
        >
          <div className="modal-panel">
            <h2 id="add-item-title" style={{ fontSize: '22px' }}>
              Adicionar item manual
            </h2>
            {newError && (
              <div className="alert alert--error" role="alert">
                {newError}
              </div>
            )}
            <div className="field">
              <label htmlFor="new-name">Nome do item</label>
              <input
                id="new-name"
                type="text"
                maxLength={DOMAIN_LIMITS.MAX_ITEM_NAME_LENGTH}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="new-cat">Categoria</label>
                <input
                  id="new-cat"
                  type="text"
                  maxLength={DOMAIN_LIMITS.MAX_CATEGORY_LENGTH}
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="new-unit">Unidade</label>
                <select
                  id="new-unit"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value as BaseUnit)}
                >
                  <option value="un">un</option>
                  <option value="g">g</option>
                  <option value="mL">mL</option>
                </select>
              </div>
            </div>
            <div className="form-grid--3 form-grid">
              <div className="field">
                <label htmlFor="new-qty">Necessidade ({newUnit})</label>
                <input
                  id="new-qty"
                  type="text"
                  inputMode="decimal"
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="new-pack">Embalagem ({newUnit})</label>
                <input
                  id="new-pack"
                  type="text"
                  inputMode="decimal"
                  value={newPack}
                  onChange={(e) => setNewPack(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="new-quote">Cotação emb. (R$)</label>
                <input
                  id="new-quote"
                  type="text"
                  inputMode="decimal"
                  value={newQuote}
                  onChange={(e) => setNewQuote(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setShowAddItem(false)}
              >
                Cancelar
              </button>
              <button type="button" className="btn" onClick={handleAddManualItem}>
                Adicionar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Despesa extra */}
      {showExtraModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="extra-title"
        >
          <div className="modal-panel">
            <h2 id="extra-title" style={{ fontSize: '22px' }}>
              {editingExtraId ? 'Editar despesa' : 'Adicionar despesa extra'}
            </h2>
            {extraError && (
              <div className="alert alert--error" role="alert">
                {extraError}
              </div>
            )}
            <div className="field">
              <label htmlFor="extra-name">Descrição</label>
              <input
                id="extra-name"
                type="text"
                maxLength={DOMAIN_LIMITS.MAX_EXTRA_NAME_LENGTH}
                value={extraName}
                onChange={(e) => setExtraName(e.target.value)}
              />
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="extra-total">Valor total (R$)</label>
                <input
                  id="extra-total"
                  type="text"
                  inputMode="decimal"
                  value={extraTotal}
                  onChange={(e) => setExtraTotal(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="extra-paid">Valor pago (R$)</label>
                <input
                  id="extra-paid"
                  type="text"
                  inputMode="decimal"
                  value={extraPaid}
                  onChange={(e) => setExtraPaid(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setShowExtraModal(false)}
              >
                Cancelar
              </button>
              <button type="button" className="btn" onClick={handleSaveExtra}>
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Orçamento-alvo */}
      {showTargetModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="target-title"
        >
          <div className="modal-panel">
            <h2 id="target-title" style={{ fontSize: '22px' }}>
              Orçamento-alvo
            </h2>
            {targetError && (
              <div className="alert alert--error" role="alert">
                {targetError}
              </div>
            )}
            <div className="field">
              <label htmlFor="target-input">Limite desejado (R$)</label>
              <input
                id="target-input"
                type="text"
                inputMode="decimal"
                placeholder="Deixe vazio para remover"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
              />
            </div>
            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setShowTargetModal(false)}
              >
                Cancelar
              </button>
              <button type="button" className="btn" onClick={handleSaveTarget}>
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Revisar planejamento com prévia de diferenças */}
      {showReviseModal && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="revise-title"
        >
          <div className="modal-panel">
            <h2 id="revise-title" style={{ fontSize: '22px' }}>
              Revisar planejamento
            </h2>
            <p className="small">
              Altere o número de convidados ou o formato de serviço. Suas compras, pagamentos,
              estoque e cotações serão preservados.
            </p>
            {reviseError && (
              <div className="alert alert--error" role="alert">
                {reviseError}
              </div>
            )}
            <div className="form-grid">
              <div className="field">
                <label htmlFor="revise-adults">Adultos</label>
                <input
                  id="revise-adults"
                  type="number"
                  min={0}
                  max={DOMAIN_LIMITS.MAX_GUESTS}
                  value={reviseAdults}
                  onChange={(e) => setReviseAdults(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="revise-kids">Crianças</label>
                <input
                  id="revise-kids"
                  type="number"
                  min={0}
                  max={DOMAIN_LIMITS.MAX_GUESTS}
                  value={reviseKids}
                  onChange={(e) => setReviseKids(e.target.value)}
                />
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="revise-service">Alimentação</label>
                <select
                  id="revise-service"
                  value={reviseService}
                  onChange={(e) => setReviseService(e.target.value as ServiceMode)}
                >
                  {(Object.keys(SERVICE_MODE_LABELS) as ServiceMode[]).map((m) => (
                    <option key={m} value={m}>
                      {SERVICE_MODE_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {reviseDiff && (
              <div className="card" style={{ padding: '14px', boxShadow: 'none' }}>
                <strong style={{ display: 'block', marginBottom: '8px' }}>
                  Prévia das diferenças ({reviseDiff.changedCount} item(ns) alterado(s))
                </strong>
                {reviseDiff.changes.length === 0 ? (
                  <p className="small">Nenhum item no planejamento.</p>
                ) : (
                  reviseDiff.changes.map((ch) => (
                    <div key={ch.itemId} className="list-row" style={{ padding: '8px 0' }}>
                      <span>{ch.name}</span>
                      <strong className="small">
                        {ch.previousNeedBase !== null
                          ? formatBaseQuantity(ch.previousNeedBase, ch.unit)
                          : '—'}{' '}
                        →{' '}
                        {ch.nextNeedBase !== null
                          ? formatBaseQuantity(ch.nextNeedBase, ch.unit)
                          : '—'}
                      </strong>
                    </div>
                  ))
                )}
              </div>
            )}

            <div className="modal-foot">
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => setShowReviseModal(false)}
              >
                Cancelar
              </button>
              <button type="button" className="btn" onClick={handleApplyRevision}>
                Aplicar revisão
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
    </Wrapper>
  );
}
