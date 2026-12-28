import type { HostTaskCategory } from './types';

export interface StarterTaskTemplate {
  readonly title: string;
  readonly category: HostTaskCategory;
}

const COMMON_TASKS: readonly StarterTaskTemplate[] = [
  { title: 'Confirmar data, horário e endereço do local', category: 'Local e data' },
  { title: 'Enviar link do convite digital aos convidados', category: 'Convites' },
  { title: 'Fechar lista final de confirmados', category: 'Convites' },
  { title: 'Revisar cardápio e quantidades com confirmados', category: 'Cardápio e compras' },
  { title: 'Confirmar encomendas e horário de entrega', category: 'Cardápio e compras' },
  { title: 'Separar gelo, bebidas e descartáveis', category: 'Dia da festa' },
];

const BY_EVENT_TYPE: Readonly<Record<string, readonly StarterTaskTemplate[]>> = {
  Aniversário: [
    ...COMMON_TASKS,
    { title: 'Encomendar bolo e docinhos', category: 'Cardápio e compras' },
    { title: 'Definir paleta e itens de decoração', category: 'Decoração' },
  ],
  Churrasco: [
    ...COMMON_TASKS,
    { title: 'Comprar carvão, acendedor e espetos', category: 'Dia da festa' },
    { title: 'Temperar e porcionar as carnes na véspera', category: 'Cardápio e compras' },
  ],
  'Chá de bebê': [
    ...COMMON_TASKS,
    { title: 'Ativar e revisar a lista de presentes', category: 'Convites' },
    { title: 'Preparar lembrancinhas e mesa de doces', category: 'Decoração' },
  ],
  Confraternização: [
    ...COMMON_TASKS,
    { title: 'Alinhar playlist, som e iluminação', category: 'Dia da festa' },
    { title: 'Organizar recepção e pontos de apoio', category: 'Local e data' },
  ],
  Casamento: [
    { title: 'Confirmar cronograma da cerimônia e recepção', category: 'Local e data' },
    { title: 'Alinhar fornecedores e contatos do dia', category: 'Geral' },
    { title: 'Enviar convite digital e acompanhar RSVP', category: 'Convites' },
    { title: 'Publicar lista de presentes', category: 'Convites' },
    { title: 'Definir recepção e validação de convidados', category: 'Dia da festa' },
    { title: 'Revisar cardápio final com buffet', category: 'Cardápio e compras' },
  ],
};

export function getStarterTasksForEventType(eventType: string): readonly StarterTaskTemplate[] {
  return BY_EVENT_TYPE[eventType] ?? COMMON_TASKS;
}
