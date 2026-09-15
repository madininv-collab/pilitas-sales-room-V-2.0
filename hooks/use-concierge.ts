/* eslint-disable react-hooks/refs */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AmenityId,
  Currency,
  ExperienceView,
  Language,
  PlanView,
  Residence,
  UnitId,
  ViewId,
} from "../lib/pilitas/types";
import {
  buildConciergeContext,
  createConciergeEngine,
  createPresentationDirector,
  createSalesRoomAdapter,
  type ActiveHighlight,
  type ConciergeAction,
  type ConciergeContext,
  type ConciergeEngine,
  type NarrationSink,
  type PresentationDirector,
  type PresentationDirectorStatus,
  type ToolResult,
} from "../lib/concierge";
import {
  clearSessionState,
  createInitialConversationState,
  loadSessionState,
  recordAmenityConsulted,
  recordFloorPlanOpened,
  recordInterruption,
  recordTourOpened,
  recordUnitShown,
  saveSessionState,
  type ConversationState,
} from "../lib/concierge/state";
import { createRemoteProvider, type ProviderMode } from "../lib/concierge/providers/remote";
import { createBrowserNarrator } from "../lib/concierge/voice/browser-narrator";
import { runPresentation } from "../lib/concierge/director/run-presentation";

export interface UseConciergeProps {
  history?: readonly { author: "visitor" | "concierge"; text: string }[];
  residences: readonly Residence[];
  selectedId: UnitId | null;
  view: ViewId;
  exploring: boolean;
  inventoryOpen: boolean;
  mapOpen?: boolean;
  interiorOpen: boolean;
  experienceView: ExperienceView;
  selectedAmenityId: AmenityId | null;
  generalPlansOpen: boolean;
  generalPlanIndex: number;
  totalGeneralPlans: number;
  planView?: PlanView;
  galleryIndex?: number;
  totalGalleryImages?: number;
  activeHighlight?: ActiveHighlight | null;
  isTyping?: boolean;
  language: Language;
  currency: Currency;
  mxnPerUsd: number;
  syncStatus: "synced" | "loading" | "unavailable" | "error" | "unknown";
  updatedAt: string | null;
  voiceInputAvailable?: boolean;
  voiceOutputAvailable?: boolean;

  selectResidence: (id: UnitId) => void;
  setFacade: (facade: ViewId) => void;
  openInventory: () => void;
  closeInventory: () => void;
  openFloorPlan: (id: UnitId, view?: PlanView) => void;
  closeExperience: () => void;
  showAmenity: (amenityId: AmenityId) => void;
  openTour: (id: UnitId) => void;
  openMap?: () => void;
  closeMap?: () => void;
  openGeneralPlans?: (index?: number) => void;
  setGeneralPlanIndex?: (index: number) => void;
  closeGeneralPlans?: () => void;
  setPlanView?: (view: PlanView) => void;
  openInteriorGallery?: (id: UnitId, index?: number) => void;
  setGalleryIndex?: (index: number) => void;
  setHighlight?: (highlight: ActiveHighlight) => void;
  clearHighlight?: () => void;
  closeTour?: () => void;
  closeAmenity?: () => void;
  setLanguage: (language: Language) => void;
  setCurrency: (currency: Currency) => void;
  appendChatMessage: (author: "visitor" | "concierge", text: string) => void;
  requestHumanHandoff?: (reason: string, preferredChannel?: "whatsapp" | "email" | "appointment") => void;
}

export interface UseConciergeReturn {
  providerMode: ProviderMode;
  isBusy: boolean;
  engine: ConciergeEngine;
  director: PresentationDirector;
  directorStatus: PresentationDirectorStatus;
  conversationState: ConversationState;
  ask: (text: string) => Promise<void>;
  startPresentation: () => Promise<void>;
  nextPresentationStep: () => Promise<void>;
  pausePresentation: () => void;
  resumePresentation: () => Promise<void>;
  stopPresentation: () => void;
  notifyManualNavigation: () => void;
  resetSession: () => void;
}

function formatActionConfirmation(action: ConciergeAction, result: ToolResult, language: Language): string {
  const es = language === "es";
  if (!result.ok) {
    return result.message;
  }

  switch (action.type) {
    case "select_residence":
      return es ? `Seleccioné la Residencia ${action.residenceId}.` : `Selected Residence ${action.residenceId}.`;
    case "set_facade":
      return es
        ? `Cambié a la fachada ${action.facade === "front" ? "principal" : "posterior"}.`
        : `Switched to the ${action.facade === "front" ? "front" : "rear"} facade.`;
    case "open_inventory":
      return es ? "Abrí el inventario de residencias." : "Opened the residences inventory.";
    case "close_inventory":
      return es ? "Cerré el inventario." : "Closed the inventory.";
    case "open_floor_plan":
      return es ? `Abrí el plano de la Residencia ${action.residenceId}.` : `Opened floor plan for Residence ${action.residenceId}.`;
    case "close_floor_plan":
      return es ? "Cerré el plano arquitectónico." : "Closed the floor plan.";
    case "show_amenity":
      return es ? `Mostrando ${action.amenityId === "lobby" ? "el Lobby" : "el Rooftop"}.` : `Showing ${action.amenityId === "lobby" ? "the Lobby" : "the Rooftop"}.`;
    case "close_amenity":
      return es ? "Cerré la vista de la amenidad." : "Closed the amenity view.";
    case "open_tour":
      return es ? `Abrí el recorrido virtual 360° de la Residencia ${action.residenceId}.` : `Opened 360° virtual tour for Residence ${action.residenceId}.`;
    case "close_tour":
      return es ? "Cerré el recorrido virtual." : "Closed the virtual tour.";
    case "open_map":
      return es ? "Abrí el mapa del vecindario de Olas Altas." : "Opened the Olas Altas neighborhood map.";
    case "close_map":
      return es ? "Cerré el mapa." : "Closed the map.";
    case "open_general_plans":
      return es ? "Abrí los planos generales del edificio." : "Opened the building general plans.";
    case "set_general_plan_index":
      return es ? `Mostrando plano general nivel ${action.index + 1}.` : `Showing general plan level ${action.index + 1}.`;
    case "close_general_plans":
      return es ? "Cerré los planos generales." : "Closed the general plans.";
    case "set_plan_view":
      return es
        ? `Cambié la vista de plano a: ${action.view === "color" ? "amueblado a color" : action.view === "clean" ? "sin cotas" : "con cotas"}.`
        : `Switched floor plan view to: ${action.view}.`;
    case "open_interior_gallery":
      return es ? `Abrí la galería de interiores de la Residencia ${action.residenceId}.` : `Opened interior gallery for Residence ${action.residenceId}.`;
    case "set_gallery_index":
      return es ? `Mostrando fotografía ${action.index + 1}.` : `Showing photograph ${action.index + 1}.`;
    case "set_highlight":
      return es ? `Resalté el elemento en pantalla.` : `Highlighted element on screen.`;
    case "clear_highlight":
      return es ? "Retiré el resaltado." : "Cleared highlight.";
    case "set_language":
      return action.language === "es" ? "Idioma cambiado a español." : "Language changed to English.";
    case "set_currency":
      return action.currency === "USD"
        ? (es ? "Mostrando precios en dólares (USD)." : "Showing prices in US Dollars (USD).")
        : (es ? "Mostrando precios en pesos mexicanos (MXN)." : "Showing prices in Mexican Pesos (MXN).");
    case "list_units":
      return es ? "Consulté el inventario de residencias." : "Retrieved residences inventory.";
    case "get_unit_details":
      return es ? `Consulté los detalles de la Residencia ${action.residenceId}.` : `Retrieved details for Residence ${action.residenceId}.`;
    case "get_project_information":
      return es ? "Consulté la información verificada del proyecto." : "Retrieved verified project information.";
    case "request_human_handoff": {
      return es
        ? "Puedes usar los botones de WhatsApp o correo de la sala para contactar al equipo de ventas. No he enviado ninguna solicitud."
        : "Use the room's WhatsApp or email buttons to contact sales. No request has been sent.";
    }
  }
}

export function useConcierge(props: UseConciergeProps): UseConciergeReturn {
  const [providerMode, setProviderMode] = useState<ProviderMode>("local_rules");
  const [isBusy, setIsBusy] = useState(false);
  const activeTurn = useRef<AbortController | null>(null);
  const [directorStatus, setDirectorStatus] = useState<PresentationDirectorStatus>({
    state: "idle",
    currentStepIndex: 0,
    totalSteps: 6,
    currentStep: null,
    resumedFromStepId: null,
    isAutoAdvancing: false,
  });

  const [conversationState, setConversationState] = useState<ConversationState>(() => {
    const saved = loadSessionState();
    return saved ?? createInitialConversationState(props.language, props.currency);
  });

  // Save session state to sessionStorage on state updates
  useEffect(() => {
    saveSessionState(conversationState);
  }, [conversationState]);

  const propsRef = useRef(props);
  propsRef.current = props;

  const getFreshContext = useCallback((): ConciergeContext => {
    const p = propsRef.current;
    return buildConciergeContext({
      residences: p.residences,
      selectedId: p.selectedId,
      view: p.view,
      exploring: p.exploring,
      inventoryOpen: p.inventoryOpen,
      mapOpen: p.mapOpen,
      interiorOpen: p.interiorOpen,
      experienceView: p.experienceView,
      selectedAmenityId: p.selectedAmenityId,
      generalPlansOpen: p.generalPlansOpen,
      generalPlanIndex: p.generalPlanIndex,
      totalGeneralPlans: p.totalGeneralPlans,
      planView: p.planView,
      galleryIndex: p.galleryIndex,
      totalGalleryImages: p.totalGalleryImages,
      activeHighlight: p.activeHighlight,
      isTyping: p.isTyping,
      language: p.language,
      currency: p.currency,
      mxnPerUsd: p.mxnPerUsd,
      syncStatus: p.syncStatus,
      updatedAt: p.updatedAt,
      voiceInputAvailable: p.voiceInputAvailable,
      voiceOutputAvailable: p.voiceOutputAvailable,
    });
  }, []);

  const narrationSink: NarrationSink = useMemo(() => createBrowserNarrator({
    append: text => propsRef.current.appendChatMessage("concierge", text),
    enabled: () => Boolean(propsRef.current.voiceOutputAvailable),
    language: () => propsRef.current.language,
  }), []);

  const adapter = useMemo(() => {
    return createSalesRoomAdapter({
      getContext: () => getFreshContext(),
      selectResidence: (id) => {
        setConversationState((prev) => recordUnitShown(prev, id));
        propsRef.current.selectResidence(id);
      },
      setFacade: (facade) => propsRef.current.setFacade(facade),
      openInventory: () => propsRef.current.openInventory(),
      closeInventory: () => propsRef.current.closeInventory(),
      openFloorPlan: (id, view) => {
        setConversationState((prev) => recordFloorPlanOpened(prev, id));
        propsRef.current.openFloorPlan(id, view);
      },
      closeExperience: () => {
        propsRef.current.closeExperience();
        propsRef.current.clearHighlight?.();
      },
      setPlanView: (view) => propsRef.current.setPlanView?.(view),
      showAmenity: (amenityId) => {
        setConversationState((prev) => recordAmenityConsulted(prev, amenityId));
        propsRef.current.showAmenity(amenityId);
      },
      closeAmenity: () => {
        propsRef.current.closeAmenity?.();
        propsRef.current.clearHighlight?.();
      },
      openTour: (id) => {
        setConversationState((prev) => recordTourOpened(prev, id));
        propsRef.current.openTour(id);
      },
      closeTour: () => {
        propsRef.current.closeTour?.();
        propsRef.current.clearHighlight?.();
      },
      openMap: () => propsRef.current.openMap?.(),
      closeMap: () => propsRef.current.closeMap?.(),
      openGeneralPlans: (idx) => propsRef.current.openGeneralPlans?.(idx),
      setGeneralPlanIndex: (idx) => propsRef.current.setGeneralPlanIndex?.(idx),
      closeGeneralPlans: () => {
        propsRef.current.closeGeneralPlans?.();
        propsRef.current.clearHighlight?.();
      },
      openInteriorGallery: (id, idx) => propsRef.current.openInteriorGallery?.(id, idx),
      setGalleryIndex: (idx) => propsRef.current.setGalleryIndex?.(idx),
      setHighlight: (highlight) => propsRef.current.setHighlight?.(highlight),
      clearHighlight: () => propsRef.current.clearHighlight?.(),
      setLanguage: (lang) => propsRef.current.setLanguage(lang),
      setCurrency: (curr) => propsRef.current.setCurrency(curr),
      requestHumanHandoff: (reason, channel) => propsRef.current.requestHumanHandoff?.(reason, channel),
    });
  }, [getFreshContext]);

  const engine = useMemo(() => {
    return createConciergeEngine({
      provider: createRemoteProvider({
        onMode: setProviderMode,
        getHistory: () => propsRef.current.history ?? [],
      }),
      salesRoom: adapter,
    });
  }, [adapter]);

  const director = useMemo(() => {
    return createPresentationDirector({
      engine,
      narrationSink,
      autoAdvance: true,
      isTyping: () => Boolean(propsRef.current.isTyping),
      onStateChange: (status) => setDirectorStatus(status),
    });
  }, [engine, narrationSink]);

  const ask = useCallback(async (raw: string) => {
    const clean = raw.trim().slice(0, 1000);
    if (!clean) return;

    activeTurn.current?.abort();
    narrationSink.stop();
    props.appendChatMessage("visitor", clean);

    const wasPresenting = director.getStatus().state === "presenting";
    const currentStep = director.getStatus().currentStep;

    // If presenting, interrupt tour and save bookmark
    if (wasPresenting && currentStep) {
      director.interrupt();
      setConversationState((prev) =>
        recordInterruption(prev, currentStep.id, director.getStatus().currentStepIndex, clean)
      );
    }

    // Check if visitor requested to resume presentation
    const normalized = clean.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (/^(?:detente|deten(?:er)?(?:\s+(?:el\s+)?(?:concierge|recorrido|tour|presentacion))?|para|pausa|silencio|stop|pause|be quiet)[.!?]*$/.test(normalized)) {
      activeTurn.current = null;
      setIsBusy(false);
      director.stop();
      props.clearHighlight?.();
      props.appendChatMessage("concierge", props.language === "es" ? "Me detengo. Puedes seguir explorando o hacer otra pregunta." : "Stopped. You can keep exploring or ask another question.");
      return;
    }
    if (/\b(?:continua|reanuda|sigue|continue|resume)\b/.test(normalized) && /\b(?:presentacion|tour|recorrido|visita)\b/.test(normalized)) {
      await director.resume();
      return;
    }

    const controller = new AbortController();
    activeTurn.current = controller;
    setIsBusy(true);
    try {
      const turn = await engine.handle({ text: clean, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (turn.decision.kind === "presentation") {
        await runPresentation(turn.decision, engine, narrationSink, controller.signal);
      } else if (turn.decision.kind === "action" && turn.toolResult) {
        await narrationSink.speak(formatActionConfirmation(turn.decision.action, turn.toolResult, propsRef.current.language), controller.signal);
      } else if (turn.decision.kind !== "action") {
        await narrationSink.speak(turn.decision.message, controller.signal);
      }
    } catch {
      if (!controller.signal.aborted) propsRef.current.appendChatMessage("concierge", propsRef.current.language === "es"
        ? "No pude completar la respuesta. Inténtalo de nuevo."
        : "I could not complete the response. Please try again.");
    } finally {
      if (activeTurn.current === controller) {
        activeTurn.current = null;
        setIsBusy(false);
      }
    }
  }, [director, engine, narrationSink, props]);

  const cancelActiveTurn = useCallback(() => {
    activeTurn.current?.abort();
    activeTurn.current = null;
    narrationSink.stop();
    setIsBusy(false);
  }, [narrationSink]);

  useEffect(() => () => {
    activeTurn.current?.abort();
    director.stop();
    narrationSink.stop();
  }, [director, narrationSink]);

  useEffect(() => {
    if (!props.voiceOutputAvailable) narrationSink.stop();
  }, [props.voiceOutputAvailable, narrationSink]);

  const startPresentation = useCallback(async () => {
    cancelActiveTurn();
    await director.start();
  }, [director, cancelActiveTurn]);

  const nextPresentationStep = useCallback(async () => {
    await director.nextStep();
  }, [director]);

  const pausePresentation = useCallback(() => {
    director.pause();
  }, [director]);

  const resumePresentation = useCallback(async () => {
    await director.resume();
  }, [director]);

  const stopPresentation = useCallback(() => {
    cancelActiveTurn();
    director.stop();
    props.clearHighlight?.();
  }, [director, props, cancelActiveTurn]);

  const notifyManualNavigation = useCallback(() => {
    cancelActiveTurn();
    director.onManualNavigation();
    props.clearHighlight?.();
  }, [director, props, cancelActiveTurn]);

  const resetSession = useCallback(() => {
    cancelActiveTurn();
    clearSessionState();
    director.stop();
    props.clearHighlight?.();
    setConversationState(createInitialConversationState(props.language, props.currency));
  }, [director, props, cancelActiveTurn]);

  return {
    providerMode,
    isBusy,
    engine,
    director,
    directorStatus,
    conversationState,
    ask,
    startPresentation,
    nextPresentationStep,
    pausePresentation,
    resumePresentation,
    stopPresentation,
    notifyManualNavigation,
    resetSession,
  };
}
