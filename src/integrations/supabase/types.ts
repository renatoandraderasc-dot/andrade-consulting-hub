export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      analise_anual: {
        Row: {
          ano: number
          created_at: string
          faturamento: number
          id: string
          lucro: number
          mes: number
          store_id: string
          volume: number
        }
        ComputedFields: never
        Insert: {
          ano: number
          created_at?: string
          faturamento?: number
          id?: string
          lucro?: number
          mes: number
          store_id: string
          volume?: number
        }
        Update: {
          ano?: number
          created_at?: string
          faturamento?: number
          id?: string
          lucro?: number
          mes?: number
          store_id?: string
          volume?: number
        }
        Relationships: [
          {
            foreignKeyName: "analise_anual_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      backup_embu_20260731: {
        Row: {
          created_at: string | null
          date: string | null
          department: string | null
          id: string | null
          meta_lucro: number | null
          meta_margem_pct: number | null
          meta_vendas: number | null
          meta_volume: number | null
          projecao_lucro: number | null
          projecao_margem_pct: number | null
          projecao_vendas: number | null
          projecao_volume: number | null
          realizado_lucro: number | null
          realizado_margem_pct: number | null
          realizado_vendas: number | null
          realizado_volume: number | null
          store_id: string | null
          tipo_dia: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          date?: string | null
          department?: string | null
          id?: string | null
          meta_lucro?: number | null
          meta_margem_pct?: number | null
          meta_vendas?: number | null
          meta_volume?: number | null
          projecao_lucro?: number | null
          projecao_margem_pct?: number | null
          projecao_vendas?: number | null
          projecao_volume?: number | null
          realizado_lucro?: number | null
          realizado_margem_pct?: number | null
          realizado_vendas?: number | null
          realizado_volume?: number | null
          store_id?: string | null
          tipo_dia?: string | null
        }
        Update: {
          created_at?: string | null
          date?: string | null
          department?: string | null
          id?: string | null
          meta_lucro?: number | null
          meta_margem_pct?: number | null
          meta_vendas?: number | null
          meta_volume?: number | null
          projecao_lucro?: number | null
          projecao_margem_pct?: number | null
          projecao_vendas?: number | null
          projecao_volume?: number | null
          realizado_lucro?: number | null
          realizado_margem_pct?: number | null
          realizado_vendas?: number | null
          realizado_volume?: number | null
          store_id?: string | null
          tipo_dia?: string | null
        }
        Relationships: []
      }
      book_carga_historica: {
        Row: {
          atualizado_em: string
          id: string
          mensagem: string | null
          mes: string
          status: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          id?: string
          mensagem?: string | null
          mes: string
          status?: string
          store_id: string
        }
        Update: {
          atualizado_em?: string
          id?: string
          mensagem?: string | null
          mes?: string
          status?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_carga_historica_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      book_fechamentos: {
        Row: {
          aprovado_em: string | null
          aprovado_por: string | null
          atualizado_em: string
          enviado_em: string | null
          gerado_em: string | null
          id: string
          insights: NonNullable<Json>
          mes: string
          plano_de_acao: string
          status: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          atualizado_em?: string
          enviado_em?: string | null
          gerado_em?: string | null
          id?: string
          insights?: NonNullable<Json>
          mes: string
          plano_de_acao?: string
          status?: string
          store_id: string
        }
        Update: {
          aprovado_em?: string | null
          aprovado_por?: string | null
          atualizado_em?: string
          enviado_em?: string | null
          gerado_em?: string | null
          id?: string
          insights?: NonNullable<Json>
          mes?: string
          plano_de_acao?: string
          status?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_fechamentos_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      book_insights: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          id: string
          mes: string
          pagina: string
          store_id: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          id?: string
          mes: string
          pagina: string
          store_id: string
          texto?: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          id?: string
          mes?: string
          pagina?: string
          store_id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_insights_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      book_kpis_mensais: {
        Row: {
          atualizado_em: string
          compras: number | null
          cupons: number | null
          departamento: string
          id: string
          itens_ativos: number | null
          itens_sem_estoque: number | null
          mes: string
          mix_itens: number | null
          ruptura_pct: number | null
          store_id: string
          volume: number | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          compras?: number | null
          cupons?: number | null
          departamento?: string
          id?: string
          itens_ativos?: number | null
          itens_sem_estoque?: number | null
          mes: string
          mix_itens?: number | null
          ruptura_pct?: number | null
          store_id: string
          volume?: number | null
        }
        Update: {
          atualizado_em?: string
          compras?: number | null
          cupons?: number | null
          departamento?: string
          id?: string
          itens_ativos?: number | null
          itens_sem_estoque?: number | null
          mes?: string
          mix_itens?: number | null
          ruptura_pct?: number | null
          store_id?: string
          volume?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "book_kpis_mensais_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      book_produtos_mensais: {
        Row: {
          atualizado_em: string
          codigo: string
          departamento: string | null
          descricao: string | null
          ean: string | null
          estoque_fim_mes: number | null
          id: string
          mes: string
          quantidade: number | null
          store_id: string
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          codigo: string
          departamento?: string | null
          descricao?: string | null
          ean?: string | null
          estoque_fim_mes?: number | null
          id?: string
          mes: string
          quantidade?: number | null
          store_id: string
          valor?: number | null
        }
        Update: {
          atualizado_em?: string
          codigo?: string
          departamento?: string | null
          descricao?: string | null
          ean?: string | null
          estoque_fim_mes?: number | null
          id?: string
          mes?: string
          quantidade?: number | null
          store_id?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "book_produtos_mensais_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      book_sync_status: {
        Row: {
          atualizado_em: string
          erro: string | null
          id: string
          linhas: number
          mes: string
          relatorio: string
          status: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          erro?: string | null
          id?: string
          linhas?: number
          mes: string
          relatorio: string
          status: string
          store_id: string
        }
        Update: {
          atualizado_em?: string
          erro?: string | null
          id?: string
          linhas?: number
          mes?: string
          relatorio?: string
          status?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "book_sync_status_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      calendario_promocional: {
        Row: {
          agv_pct: number | null
          created_at: string
          data_fim: string
          data_inicio: string
          destaque: boolean
          id: string
          nome: string
          store_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agv_pct?: number | null
          created_at?: string
          data_fim: string
          data_inicio: string
          destaque?: boolean
          id?: string
          nome?: string
          store_id: string
          updated_at?: string
        }
        Update: {
          agv_pct?: number | null
          created_at?: string
          data_fim?: string
          data_inicio?: string
          destaque?: boolean
          id?: string
          nome?: string
          store_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendario_promocional_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_answers: {
        Row: {
          checked: boolean
          created_at: string
          id: string
          photo_url: string | null
          question_id: string
          score: number
          submission_id: string
        }
        ComputedFields: never
        Insert: {
          checked?: boolean
          created_at?: string
          id?: string
          photo_url?: string | null
          question_id: string
          score?: number
          submission_id: string
        }
        Update: {
          checked?: boolean
          created_at?: string
          id?: string
          photo_url?: string | null
          question_id?: string
          score?: number
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "checklist_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_answers_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "checklist_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_questions: {
        Row: {
          created_at: string
          department_id: string
          id: string
          points: number
          requires_photo: boolean
          sort_order: number
          text: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          points?: number
          requires_photo?: boolean
          sort_order?: number
          text: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          points?: number
          requires_photo?: boolean
          sort_order?: number
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_questions_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      checklist_submissions: {
        Row: {
          completed_at: string
          department_id: string
          id: string
          store_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          department_id: string
          id?: string
          store_id?: string | null
          user_id: string
        }
        Update: {
          completed_at?: string
          department_id?: string
          id?: string
          store_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_submissions_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_submissions_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      cliente_concorrentes: {
        Row: {
          apelido: string | null
          ativo: boolean
          created_at: string
          id: string
          prioridade: number
          site_concorrente_id: string
          store_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          apelido?: string | null
          ativo?: boolean
          created_at?: string
          id?: string
          prioridade?: number
          site_concorrente_id: string
          store_id: string
          updated_at?: string
        }
        Update: {
          apelido?: string | null
          ativo?: boolean
          created_at?: string
          id?: string
          prioridade?: number
          site_concorrente_id?: string
          store_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cliente_concorrentes_site_concorrente_id_fkey"
            columns: ["site_concorrente_id"]
            isOneToOne: false
            referencedRelation: "sites_concorrentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cliente_concorrentes_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      compras_alcada_config: {
        Row: {
          departamento: string
          id: string
          limite_dentro_dias: number
          limite_fora_dias: number
          limite_variacao_pct: number
          store_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          departamento?: string
          id?: string
          limite_dentro_dias?: number
          limite_fora_dias?: number
          limite_variacao_pct?: number
          store_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          departamento?: string
          id?: string
          limite_dentro_dias?: number
          limite_fora_dias?: number
          limite_variacao_pct?: number
          store_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compras_alcada_config_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      compras_config: {
        Row: {
          ano: number
          hist_fim: string
          hist_inicio: string
          id: string
          mes: number
          meta_venda_mes: number
          parcelas_excesso: number
          store_id: string
        }
        ComputedFields: never
        Insert: {
          ano: number
          hist_fim: string
          hist_inicio: string
          id?: string
          mes: number
          meta_venda_mes?: number
          parcelas_excesso?: number
          store_id: string
        }
        Update: {
          ano?: number
          hist_fim?: string
          hist_inicio?: string
          id?: string
          mes?: number
          meta_venda_mes?: number
          parcelas_excesso?: number
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "compras_config_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      compras_departamento: {
        Row: {
          ativo: boolean
          departamento: string
          id: string
          store_id: string
          tx_perdas: number
          tx_recuperacao: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          departamento: string
          id?: string
          store_id: string
          tx_perdas?: number
          tx_recuperacao?: number
        }
        Update: {
          ativo?: boolean
          departamento?: string
          id?: string
          store_id?: string
          tx_perdas?: number
          tx_recuperacao?: number
        }
        Relationships: [
          {
            foreignKeyName: "compras_departamento_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      compras_historico: {
        Row: {
          ano: number
          atualizado_em: string
          cmv: number
          compra: number
          departamento: string
          id: string
          mes: number
          store_id: string
          venda: number
        }
        ComputedFields: never
        Insert: {
          ano: number
          atualizado_em?: string
          cmv?: number
          compra?: number
          departamento: string
          id?: string
          mes: number
          store_id: string
          venda?: number
        }
        Update: {
          ano?: number
          atualizado_em?: string
          cmv?: number
          compra?: number
          departamento?: string
          id?: string
          mes?: number
          store_id?: string
          venda?: number
        }
        Relationships: [
          {
            foreignKeyName: "compras_historico_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      compras_meta: {
        Row: {
          ano: number
          cmv_hist: number | null
          cmv_pct: number | null
          compra_hist: number | null
          compra_sobre_venda: number
          departamento: string
          excesso_hist: number | null
          gerado_em: string
          id: string
          mes: number
          meta_compra: number
          meta_lucro: number | null
          meta_pagamentos: number | null
          meta_venda: number
          parcela_excesso: number
          participacao: number
          store_id: string
          venda_hist: number | null
        }
        ComputedFields: never
        Insert: {
          ano: number
          cmv_hist?: number | null
          cmv_pct?: number | null
          compra_hist?: number | null
          compra_sobre_venda?: number
          departamento: string
          excesso_hist?: number | null
          gerado_em?: string
          id?: string
          mes: number
          meta_compra?: number
          meta_lucro?: number | null
          meta_pagamentos?: number | null
          meta_venda?: number
          parcela_excesso?: number
          participacao?: number
          store_id: string
          venda_hist?: number | null
        }
        Update: {
          ano?: number
          cmv_hist?: number | null
          cmv_pct?: number | null
          compra_hist?: number | null
          compra_sobre_venda?: number
          departamento?: string
          excesso_hist?: number | null
          gerado_em?: string
          id?: string
          mes?: number
          meta_compra?: number
          meta_lucro?: number | null
          meta_pagamentos?: number | null
          meta_venda?: number
          parcela_excesso?: number
          participacao?: number
          store_id?: string
          venda_hist?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "compras_meta_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      concorrentes: {
        Row: {
          ativo: boolean
          cep_referencia: string | null
          created_at: string
          host: string
          id: string
          nome: string
          plataforma: string
          praca_esperada: string | null
          region_id: string | null
          sales_channel: number
          seller_id: string | null
          seller_nome: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cep_referencia?: string | null
          created_at?: string
          host: string
          id?: string
          nome: string
          plataforma?: string
          praca_esperada?: string | null
          region_id?: string | null
          sales_channel?: number
          seller_id?: string | null
          seller_nome?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cep_referencia?: string | null
          created_at?: string
          host?: string
          id?: string
          nome?: string
          plataforma?: string
          praca_esperada?: string | null
          region_id?: string | null
          sales_channel?: number
          seller_id?: string | null
          seller_nome?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      controladoria_conta: {
        Row: {
          created_at: string
          id: string
          nome: string
          store_id: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nome: string
          store_id: string
          tipo?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          store_id?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "controladoria_conta_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_convites: {
        Row: {
          bloqueado_ate: string | null
          cotacao_id: string
          created_at: string
          fornecedor_id: string
          id: string
          primeiro_acesso_em: string | null
          respondido_em: string | null
          tentativas: number
          token: string
        }
        ComputedFields: never
        Insert: {
          bloqueado_ate?: string | null
          cotacao_id: string
          created_at?: string
          fornecedor_id: string
          id?: string
          primeiro_acesso_em?: string | null
          respondido_em?: string | null
          tentativas?: number
          token?: string
        }
        Update: {
          bloqueado_ate?: string | null
          cotacao_id?: string
          created_at?: string
          fornecedor_id?: string
          id?: string
          primeiro_acesso_em?: string | null
          respondido_em?: string | null
          tentativas?: number
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_convites_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotacao_convites_fornecedor_id_fkey"
            columns: ["fornecedor_id"]
            isOneToOne: false
            referencedRelation: "cotacao_fornecedores"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_fornecedores: {
        Row: {
          ativo: boolean
          codigo_erp: string
          contato: string
          created_at: string
          created_by: string
          email: string
          id: string
          nome: string
          senha: string
          store_id: string
          telefone: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo_erp?: string
          contato?: string
          created_at?: string
          created_by?: string
          email?: string
          id?: string
          nome: string
          senha: string
          store_id: string
          telefone?: string
        }
        Update: {
          ativo?: boolean
          codigo_erp?: string
          contato?: string
          created_at?: string
          created_by?: string
          email?: string
          id?: string
          nome?: string
          senha?: string
          store_id?: string
          telefone?: string
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_fornecedores_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_itens: {
        Row: {
          categoria: string
          codigo: string
          cotacao_id: string
          descricao: string
          ean: string
          id: string
          ordem: number
          quantidade: number
          unidade: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          codigo?: string
          cotacao_id: string
          descricao: string
          ean?: string
          id?: string
          ordem?: number
          quantidade?: number
          unidade?: string
        }
        Update: {
          categoria?: string
          codigo?: string
          cotacao_id?: string
          descricao?: string
          ean?: string
          id?: string
          ordem?: number
          quantidade?: number
          unidade?: string
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_itens_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_loja_itens: {
        Row: {
          categoria: string
          codigo: string
          created_at: string
          created_by: string | null
          created_nome: string | null
          descricao: string
          ean: string
          id: string
          quantidade: number
          store_id: string
          sugestao: number | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          codigo: string
          created_at?: string
          created_by?: string | null
          created_nome?: string | null
          descricao?: string
          ean?: string
          id?: string
          quantidade?: number
          store_id: string
          sugestao?: number | null
        }
        Update: {
          categoria?: string
          codigo?: string
          created_at?: string
          created_by?: string | null
          created_nome?: string | null
          descricao?: string
          ean?: string
          id?: string
          quantidade?: number
          store_id?: string
          sugestao?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_loja_itens_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_loja_parametros: {
        Row: {
          cobertura_dias: number
          lead_time_dias: number
          seguranca_dias: number
          store_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          cobertura_dias?: number
          lead_time_dias?: number
          seguranca_dias?: number
          store_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cobertura_dias?: number
          lead_time_dias?: number
          seguranca_dias?: number
          store_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_loja_parametros_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_pedido_itens: {
        Row: {
          cotacao_id: string
          id: string
          item_id: string
          parametros: NonNullable<Json>
          pedido_id: string
          preco: number
          quantidade: number
          sugestao: number | null
        }
        ComputedFields: never
        Insert: {
          cotacao_id: string
          id?: string
          item_id: string
          parametros?: NonNullable<Json>
          pedido_id: string
          preco: number
          quantidade: number
          sugestao?: number | null
        }
        Update: {
          cotacao_id?: string
          id?: string
          item_id?: string
          parametros?: NonNullable<Json>
          pedido_id?: string
          preco?: number
          quantidade?: number
          sugestao?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_pedido_itens_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotacao_pedido_itens_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "cotacao_itens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotacao_pedido_itens_pedido_id_fkey"
            columns: ["pedido_id"]
            isOneToOne: false
            referencedRelation: "cotacao_pedidos"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_pedidos: {
        Row: {
          aprovado_em: string
          aprovado_nome: string | null
          aprovado_por: string
          convite_id: string
          cotacao_id: string
          dias_cobertura: number | null
          erp_enviado_em: string | null
          erp_erro: string | null
          erp_pedido: string | null
          id: string
          total: number
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string
          aprovado_nome?: string | null
          aprovado_por?: string
          convite_id: string
          cotacao_id: string
          dias_cobertura?: number | null
          erp_enviado_em?: string | null
          erp_erro?: string | null
          erp_pedido?: string | null
          id?: string
          total?: number
        }
        Update: {
          aprovado_em?: string
          aprovado_nome?: string | null
          aprovado_por?: string
          convite_id?: string
          cotacao_id?: string
          dias_cobertura?: number | null
          erp_enviado_em?: string | null
          erp_erro?: string | null
          erp_pedido?: string | null
          id?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_pedidos_convite_id_fkey"
            columns: ["convite_id"]
            isOneToOne: false
            referencedRelation: "cotacao_convites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotacao_pedidos_cotacao_id_fkey"
            columns: ["cotacao_id"]
            isOneToOne: false
            referencedRelation: "cotacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacao_precos: {
        Row: {
          convite_id: string
          id: string
          item_id: string
          observacao: string
          preco: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          convite_id: string
          id?: string
          item_id: string
          observacao?: string
          preco: number
          updated_at?: string
        }
        Update: {
          convite_id?: string
          id?: string
          item_id?: string
          observacao?: string
          preco?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cotacao_precos_convite_id_fkey"
            columns: ["convite_id"]
            isOneToOne: false
            referencedRelation: "cotacao_convites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cotacao_precos_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "cotacao_itens"
            referencedColumns: ["id"]
          },
        ]
      }
      cotacoes: {
        Row: {
          created_at: string
          created_by: string
          created_nome: string | null
          encerrada_em: string | null
          id: string
          observacao: string
          prazo: string | null
          status: string
          store_id: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          created_nome?: string | null
          encerrada_em?: string | null
          id?: string
          observacao?: string
          prazo?: string | null
          status?: string
          store_id: string
          titulo: string
        }
        Update: {
          created_at?: string
          created_by?: string
          created_nome?: string | null
          encerrada_em?: string | null
          id?: string
          observacao?: string
          prazo?: string | null
          status?: string
          store_id?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "cotacoes_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_workspaces: {
        Row: {
          data: NonNullable<Json>
          enabled: boolean
          store_name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          enabled?: boolean
          store_name?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          data?: NonNullable<Json>
          enabled?: boolean
          store_name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      departments: {
        Row: {
          created_at: string
          id: string
          name: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      encarte_agenda_loja: {
        Row: {
          ativo: boolean
          calendario_id: string | null
          created_at: string
          dia_semana_fim: number
          dia_semana_inicio: number
          id: string
          modelo_id: string
          nome: string
          store_id: string
          ultima_geracao: string | null
          ultimo_erro: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          calendario_id?: string | null
          created_at?: string
          dia_semana_fim: number
          dia_semana_inicio: number
          id?: string
          modelo_id: string
          nome: string
          store_id: string
          ultima_geracao?: string | null
          ultimo_erro?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          calendario_id?: string | null
          created_at?: string
          dia_semana_fim?: number
          dia_semana_inicio?: number
          id?: string
          modelo_id?: string
          nome?: string
          store_id?: string
          ultima_geracao?: string | null
          ultimo_erro?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "encarte_agenda_loja_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_calendario: {
        Row: {
          agressivo: boolean
          agv_pct: number
          created_at: string
          dia_fim: number
          dia_inicio: number
          id: string
          modelo_id: string | null
          nome: string
          ordem: number
          tipo_faixa: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agressivo?: boolean
          agv_pct?: number
          created_at?: string
          dia_fim: number
          dia_inicio: number
          id?: string
          modelo_id?: string | null
          nome: string
          ordem?: number
          tipo_faixa?: string
          updated_at?: string
        }
        Update: {
          agressivo?: boolean
          agv_pct?: number
          created_at?: string
          dia_fim?: number
          dia_inicio?: number
          id?: string
          modelo_id?: string | null
          nome?: string
          ordem?: number
          tipo_faixa?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "encarte_calendario_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "encarte_modelo"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_categoria: {
        Row: {
          amarelo: boolean
          created_at: string
          departamento: string | null
          id: string
          neutro: boolean
          nome: string
          ordem: number
          termos: string[]
          updated_at: string
          vermelho: boolean
        }
        ComputedFields: never
        Insert: {
          amarelo?: boolean
          created_at?: string
          departamento?: string | null
          id?: string
          neutro?: boolean
          nome: string
          ordem?: number
          termos?: string[]
          updated_at?: string
          vermelho?: boolean
        }
        Update: {
          amarelo?: boolean
          created_at?: string
          departamento?: string | null
          id?: string
          neutro?: boolean
          nome?: string
          ordem?: number
          termos?: string[]
          updated_at?: string
          vermelho?: boolean
        }
        Relationships: []
      }
      encarte_categoria_map: {
        Row: {
          categoria_id: string
          created_at: string
          grupo: string | null
          id: string
          secao: string | null
          store_id: string
          subgrupo: string | null
        }
        ComputedFields: never
        Insert: {
          categoria_id: string
          created_at?: string
          grupo?: string | null
          id?: string
          secao?: string | null
          store_id: string
          subgrupo?: string | null
        }
        Update: {
          categoria_id?: string
          created_at?: string
          grupo?: string | null
          id?: string
          secao?: string | null
          store_id?: string
          subgrupo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "encarte_categoria_map_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "encarte_categoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "encarte_categoria_map_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_categoria_obrigatoria: {
        Row: {
          ativo: boolean
          created_at: string
          departamento: string
          exceto: string[]
          id: string
          nome: string
          quantidade: number
          store_id: string | null
          termos: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          departamento: string
          exceto?: string[]
          id?: string
          nome: string
          quantidade?: number
          store_id?: string | null
          termos: string[]
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          departamento?: string
          exceto?: string[]
          id?: string
          nome?: string
          quantidade?: number
          store_id?: string | null
          termos?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "encarte_categoria_obrigatoria_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_config_loja: {
        Row: {
          capa_giro_top_pct: number | null
          carga_tributaria_pct: number
          created_at: string
          estoque_dinamico_alto_dias: number
          estoque_dinamico_janela_dias: number
          estoque_dinamico_modo: string
          familia_criterio: string
          familia_escopo: string
          familia_sem_opcao: string
          fecha_domingo: boolean
          gerar_automatico: boolean
          gerar_dias_antes: number
          id: string
          janela_nao_repetir_semanas: number
          margem_minima_pct: number
          nao_repetir_criterio: string
          nao_repetir_futuros: boolean
          nao_repetir_rigido: boolean
          preco_modo: string
          prioridade_promocao_dias: number
          promo_janela_dias: number
          split_capa: number
          split_verso: number
          store_id: string
          total_itens: number
          updated_at: string
          usa_preco_clube: boolean
          variacao_max_pct: number
          venda_minima_periodo: number
        }
        ComputedFields: never
        Insert: {
          capa_giro_top_pct?: number | null
          carga_tributaria_pct?: number
          created_at?: string
          estoque_dinamico_alto_dias?: number
          estoque_dinamico_janela_dias?: number
          estoque_dinamico_modo?: string
          familia_criterio?: string
          familia_escopo?: string
          familia_sem_opcao?: string
          fecha_domingo?: boolean
          gerar_automatico?: boolean
          gerar_dias_antes?: number
          id?: string
          janela_nao_repetir_semanas?: number
          margem_minima_pct?: number
          nao_repetir_criterio?: string
          nao_repetir_futuros?: boolean
          nao_repetir_rigido?: boolean
          preco_modo?: string
          prioridade_promocao_dias?: number
          promo_janela_dias?: number
          split_capa?: number
          split_verso?: number
          store_id: string
          total_itens?: number
          updated_at?: string
          usa_preco_clube?: boolean
          variacao_max_pct?: number
          venda_minima_periodo?: number
        }
        Update: {
          capa_giro_top_pct?: number | null
          carga_tributaria_pct?: number
          created_at?: string
          estoque_dinamico_alto_dias?: number
          estoque_dinamico_janela_dias?: number
          estoque_dinamico_modo?: string
          familia_criterio?: string
          familia_escopo?: string
          familia_sem_opcao?: string
          fecha_domingo?: boolean
          gerar_automatico?: boolean
          gerar_dias_antes?: number
          id?: string
          janela_nao_repetir_semanas?: number
          margem_minima_pct?: number
          nao_repetir_criterio?: string
          nao_repetir_futuros?: boolean
          nao_repetir_rigido?: boolean
          preco_modo?: string
          prioridade_promocao_dias?: number
          promo_janela_dias?: number
          split_capa?: number
          split_verso?: number
          store_id?: string
          total_itens?: number
          updated_at?: string
          usa_preco_clube?: boolean
          variacao_max_pct?: number
          venda_minima_periodo?: number
        }
        Relationships: [
          {
            foreignKeyName: "encarte_config_loja_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_gerado: {
        Row: {
          agenda_id: string | null
          agv_pct: number | null
          calendario_id: string | null
          criado_em: string
          criado_por: string | null
          data_fim: string | null
          data_inicio: string | null
          diagnostico: Json | null
          gerado_automatico: boolean
          id: string
          lista_manual_id: string | null
          modelo_id: string | null
          nome: string
          promocao_itens: number | null
          promocao_programada_em: string | null
          promocao_programada_por: string | null
          status: string
          store_id: string
          tipo_faixa: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agenda_id?: string | null
          agv_pct?: number | null
          calendario_id?: string | null
          criado_em?: string
          criado_por?: string | null
          data_fim?: string | null
          data_inicio?: string | null
          diagnostico?: Json | null
          gerado_automatico?: boolean
          id?: string
          lista_manual_id?: string | null
          modelo_id?: string | null
          nome: string
          promocao_itens?: number | null
          promocao_programada_em?: string | null
          promocao_programada_por?: string | null
          status?: string
          store_id: string
          tipo_faixa?: string | null
          updated_at?: string
        }
        Update: {
          agenda_id?: string | null
          agv_pct?: number | null
          calendario_id?: string | null
          criado_em?: string
          criado_por?: string | null
          data_fim?: string | null
          data_inicio?: string | null
          diagnostico?: Json | null
          gerado_automatico?: boolean
          id?: string
          lista_manual_id?: string | null
          modelo_id?: string | null
          nome?: string
          promocao_itens?: number | null
          promocao_programada_em?: string | null
          promocao_programada_por?: string | null
          status?: string
          store_id?: string
          tipo_faixa?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "encarte_gerado_calendario_id_fkey"
            columns: ["calendario_id"]
            isOneToOne: false
            referencedRelation: "encarte_calendario"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "encarte_gerado_lista_manual_id_fkey"
            columns: ["lista_manual_id"]
            isOneToOne: false
            referencedRelation: "encarte_manual_lista"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "encarte_gerado_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "encarte_modelo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "encarte_gerado_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_item: {
        Row: {
          alerta: string | null
          aprovado: boolean
          categoria: string | null
          ciente: boolean
          codigo: string | null
          created_at: string
          custo: number | null
          departamento: string | null
          descricao: string | null
          ean: string | null
          encarte_id: string
          estoque: number | null
          face: string | null
          giro_90d: number | null
          id: string
          indice_elast: number | null
          margem_atual: number | null
          margem_clube: number | null
          margem_oferta: number | null
          motivo: Json | null
          motivo_escolha: string | null
          nivel_relaxamento: number
          observacao: string | null
          ordem: number
          origem: string
          pmz: number | null
          posicao: number | null
          preco_clube: number | null
          preco_oferta: number | null
          regra_posicao_id: string | null
          score: number | null
          tipo_faixa: string | null
          travado: boolean
          venda_atual: number | null
          volume_30d: number | null
        }
        ComputedFields: never
        Insert: {
          alerta?: string | null
          aprovado?: boolean
          categoria?: string | null
          ciente?: boolean
          codigo?: string | null
          created_at?: string
          custo?: number | null
          departamento?: string | null
          descricao?: string | null
          ean?: string | null
          encarte_id: string
          estoque?: number | null
          face?: string | null
          giro_90d?: number | null
          id?: string
          indice_elast?: number | null
          margem_atual?: number | null
          margem_clube?: number | null
          margem_oferta?: number | null
          motivo?: Json | null
          motivo_escolha?: string | null
          nivel_relaxamento?: number
          observacao?: string | null
          ordem?: number
          origem?: string
          pmz?: number | null
          posicao?: number | null
          preco_clube?: number | null
          preco_oferta?: number | null
          regra_posicao_id?: string | null
          score?: number | null
          tipo_faixa?: string | null
          travado?: boolean
          venda_atual?: number | null
          volume_30d?: number | null
        }
        Update: {
          alerta?: string | null
          aprovado?: boolean
          categoria?: string | null
          ciente?: boolean
          codigo?: string | null
          created_at?: string
          custo?: number | null
          departamento?: string | null
          descricao?: string | null
          ean?: string | null
          encarte_id?: string
          estoque?: number | null
          face?: string | null
          giro_90d?: number | null
          id?: string
          indice_elast?: number | null
          margem_atual?: number | null
          margem_clube?: number | null
          margem_oferta?: number | null
          motivo?: Json | null
          motivo_escolha?: string | null
          nivel_relaxamento?: number
          observacao?: string | null
          ordem?: number
          origem?: string
          pmz?: number | null
          posicao?: number | null
          preco_clube?: number | null
          preco_oferta?: number | null
          regra_posicao_id?: string | null
          score?: number | null
          tipo_faixa?: string | null
          travado?: boolean
          venda_atual?: number | null
          volume_30d?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "encarte_item_encarte_id_fkey"
            columns: ["encarte_id"]
            isOneToOne: false
            referencedRelation: "encarte_gerado"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "encarte_item_encarte_id_fkey"
            columns: ["encarte_id"]
            isOneToOne: false
            referencedRelation: "encarte_historico_itens"
            referencedColumns: ["encarte_id"]
          },
          {
            foreignKeyName: "encarte_item_regra_posicao_id_fkey"
            columns: ["regra_posicao_id"]
            isOneToOne: false
            referencedRelation: "encarte_posicao_efetiva"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "encarte_item_regra_posicao_id_fkey"
            columns: ["regra_posicao_id"]
            isOneToOne: false
            referencedRelation: "encarte_posicao_regra"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_itens: {
        Row: {
          created_at: string
          destaque: boolean
          encarte_id: string
          id: string
          observacao: string | null
          ordem: number
          preco_de: number | null
          preco_oferta: number
          produto_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          destaque?: boolean
          encarte_id: string
          id?: string
          observacao?: string | null
          ordem?: number
          preco_de?: number | null
          preco_oferta: number
          produto_id?: string | null
        }
        Update: {
          created_at?: string
          destaque?: boolean
          encarte_id?: string
          id?: string
          observacao?: string | null
          ordem?: number
          preco_de?: number | null
          preco_oferta?: number
          produto_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "encarte_itens_encarte_id_fkey"
            columns: ["encarte_id"]
            isOneToOne: false
            referencedRelation: "encartes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "encarte_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_manual_item: {
        Row: {
          codigo: string | null
          codigo_digitado: string | null
          created_at: string
          custo: number | null
          descricao: string | null
          descricao_encarte: string | null
          ean: string | null
          encontrado: boolean
          estoque: number | null
          grupo: string | null
          id: string
          lista_id: string
          margem_clube_pct: number | null
          margem_encarte_pct: number | null
          margem_pct: number | null
          observacao: string | null
          ordem: number
          posicao: string
          preco_clube: number | null
          preco_encarte: number | null
          preco_venda: number | null
          secao: string | null
          snapshot: Json | null
        }
        ComputedFields: never
        Insert: {
          codigo?: string | null
          codigo_digitado?: string | null
          created_at?: string
          custo?: number | null
          descricao?: string | null
          descricao_encarte?: string | null
          ean?: string | null
          encontrado?: boolean
          estoque?: number | null
          grupo?: string | null
          id?: string
          lista_id: string
          margem_clube_pct?: number | null
          margem_encarte_pct?: number | null
          margem_pct?: number | null
          observacao?: string | null
          ordem?: number
          posicao?: string
          preco_clube?: number | null
          preco_encarte?: number | null
          preco_venda?: number | null
          secao?: string | null
          snapshot?: Json | null
        }
        Update: {
          codigo?: string | null
          codigo_digitado?: string | null
          created_at?: string
          custo?: number | null
          descricao?: string | null
          descricao_encarte?: string | null
          ean?: string | null
          encontrado?: boolean
          estoque?: number | null
          grupo?: string | null
          id?: string
          lista_id?: string
          margem_clube_pct?: number | null
          margem_encarte_pct?: number | null
          margem_pct?: number | null
          observacao?: string | null
          ordem?: number
          posicao?: string
          preco_clube?: number | null
          preco_encarte?: number | null
          preco_venda?: number | null
          secao?: string | null
          snapshot?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "encarte_manual_item_lista_id_fkey"
            columns: ["lista_id"]
            isOneToOne: false
            referencedRelation: "encarte_manual_lista"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_manual_lista: {
        Row: {
          created_at: string
          criado_por: string | null
          data_referencia: string
          id: string
          nome: string
          store_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criado_por?: string | null
          data_referencia?: string
          id?: string
          nome: string
          store_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          criado_por?: string | null
          data_referencia?: string
          id?: string
          nome?: string
          store_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "encarte_manual_lista_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_modelo: {
        Row: {
          created_at: string
          id: string
          nome: string
          padrao: boolean
          store_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nome: string
          padrao?: boolean
          store_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          padrao?: boolean
          store_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "encarte_modelo_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_modelo_slot: {
        Row: {
          categoria: string | null
          created_at: string
          departamento: string | null
          face: string
          id: string
          modelo_id: string
          posicao: number
          tipo_faixa: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          created_at?: string
          departamento?: string | null
          face: string
          id?: string
          modelo_id: string
          posicao: number
          tipo_faixa?: string
        }
        Update: {
          categoria?: string | null
          created_at?: string
          departamento?: string | null
          face?: string
          id?: string
          modelo_id?: string
          posicao?: number
          tipo_faixa?: string
        }
        Relationships: [
          {
            foreignKeyName: "encarte_modelo_slot_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "encarte_modelo"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_posicao_regra: {
        Row: {
          ativo: boolean
          categoria_id: string | null
          codigo: string | null
          created_at: string
          departamento: string | null
          descricao: string | null
          ean: string | null
          fixo: boolean
          id: string
          observacao: string | null
          posicao: string
          prioridade: number
          slot_preferido: number | null
          store_id: string
          tipo_alvo: string
          tipo_faixa: string | null
          updated_at: string
          vigencia_fim: string | null
          vigencia_inicio: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria_id?: string | null
          codigo?: string | null
          created_at?: string
          departamento?: string | null
          descricao?: string | null
          ean?: string | null
          fixo?: boolean
          id?: string
          observacao?: string | null
          posicao?: string
          prioridade?: number
          slot_preferido?: number | null
          store_id: string
          tipo_alvo?: string
          tipo_faixa?: string | null
          updated_at?: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Update: {
          ativo?: boolean
          categoria_id?: string | null
          codigo?: string | null
          created_at?: string
          departamento?: string | null
          descricao?: string | null
          ean?: string | null
          fixo?: boolean
          id?: string
          observacao?: string | null
          posicao?: string
          prioridade?: number
          slot_preferido?: number | null
          store_id?: string
          tipo_alvo?: string
          tipo_faixa?: string | null
          updated_at?: string
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "encarte_posicao_regra_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "encarte_categoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "encarte_posicao_regra_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_promo_evento: {
        Row: {
          codigo: string
          created_at: string
          data_fim: string
          data_inicio: string
          descricao: string | null
          id: string
          nome_encarte: string | null
          observacao: string | null
          origem: string
          preco_clube: number | null
          preco_oferta: number | null
          store_id: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          created_at?: string
          data_fim: string
          data_inicio: string
          descricao?: string | null
          id?: string
          nome_encarte?: string | null
          observacao?: string | null
          origem?: string
          preco_clube?: number | null
          preco_oferta?: number | null
          store_id: string
        }
        Update: {
          codigo?: string
          created_at?: string
          data_fim?: string
          data_inicio?: string
          descricao?: string | null
          id?: string
          nome_encarte?: string | null
          observacao?: string | null
          origem?: string
          preco_clube?: number | null
          preco_oferta?: number | null
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "encarte_promo_evento_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_regra_faixa: {
        Row: {
          desconto_max_pct: number
          id: string
          janela_giro_dias: number
          margem_minima_pct: number
          peso_concorrente: number
          peso_estoque: number
          peso_giro: number
          peso_margem: number
          peso_promo: number
          tipo_faixa: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          desconto_max_pct?: number
          id?: string
          janela_giro_dias?: number
          margem_minima_pct?: number
          peso_concorrente?: number
          peso_estoque?: number
          peso_giro?: number
          peso_margem?: number
          peso_promo?: number
          tipo_faixa: string
          updated_at?: string
        }
        Update: {
          desconto_max_pct?: number
          id?: string
          janela_giro_dias?: number
          margem_minima_pct?: number
          peso_concorrente?: number
          peso_estoque?: number
          peso_giro?: number
          peso_margem?: number
          peso_promo?: number
          tipo_faixa?: string
          updated_at?: string
        }
        Relationships: []
      }
      encarte_regra_produto: {
        Row: {
          acao: string
          ativo: boolean
          created_at: string
          departamento: string | null
          exceto: string[]
          face: string | null
          id: string
          nome: string
          observacao: string | null
          store_id: string | null
          termos: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acao?: string
          ativo?: boolean
          created_at?: string
          departamento?: string | null
          exceto?: string[]
          face?: string | null
          id?: string
          nome: string
          observacao?: string | null
          store_id?: string | null
          termos: string[]
          updated_at?: string
        }
        Update: {
          acao?: string
          ativo?: boolean
          created_at?: string
          departamento?: string | null
          exceto?: string[]
          face?: string | null
          id?: string
          nome?: string
          observacao?: string | null
          store_id?: string | null
          termos?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "encarte_regra_produto_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encartes: {
        Row: {
          colunas: number
          created_at: string
          formato: string
          id: string
          loja_endereco: string | null
          loja_logo_url: string | null
          loja_nome: string | null
          loja_telefone: string | null
          nome: string
          tema: string
          titulo: string | null
          updated_at: string
          validade_ate: string | null
          validade_de: string | null
        }
        ComputedFields: never
        Insert: {
          colunas?: number
          created_at?: string
          formato?: string
          id?: string
          loja_endereco?: string | null
          loja_logo_url?: string | null
          loja_nome?: string | null
          loja_telefone?: string | null
          nome: string
          tema?: string
          titulo?: string | null
          updated_at?: string
          validade_ate?: string | null
          validade_de?: string | null
        }
        Update: {
          colunas?: number
          created_at?: string
          formato?: string
          id?: string
          loja_endereco?: string | null
          loja_logo_url?: string | null
          loja_nome?: string | null
          loja_telefone?: string | null
          nome?: string
          tema?: string
          titulo?: string | null
          updated_at?: string
          validade_ate?: string | null
          validade_de?: string | null
        }
        Relationships: []
      }
      escala_alocacoes: {
        Row: {
          data: string
          fim: string | null
          funcionario_id: string
          id: string
          inicio: string | null
          intervalo_inicio: string | null
          intervalo_min: number | null
          observacao: string | null
          origem: string
          periodo_id: string
          status: Database["public"]["Enums"]["escala_status_dia"]
          store_id: string
          travado: boolean
          turno_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          data: string
          fim?: string | null
          funcionario_id: string
          id?: string
          inicio?: string | null
          intervalo_inicio?: string | null
          intervalo_min?: number | null
          observacao?: string | null
          origem?: string
          periodo_id: string
          status: Database["public"]["Enums"]["escala_status_dia"]
          store_id: string
          travado?: boolean
          turno_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: string
          fim?: string | null
          funcionario_id?: string
          id?: string
          inicio?: string | null
          intervalo_inicio?: string | null
          intervalo_min?: number | null
          observacao?: string | null
          origem?: string
          periodo_id?: string
          status?: Database["public"]["Enums"]["escala_status_dia"]
          store_id?: string
          travado?: boolean
          turno_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "escala_alocacoes_funcionario_id_fkey"
            columns: ["funcionario_id"]
            isOneToOne: false
            referencedRelation: "escala_funcionarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala_alocacoes_periodo_id_fkey"
            columns: ["periodo_id"]
            isOneToOne: false
            referencedRelation: "escala_periodos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala_alocacoes_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala_alocacoes_turno_id_fkey"
            columns: ["turno_id"]
            isOneToOne: false
            referencedRelation: "escala_turnos"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_ausencias: {
        Row: {
          created_at: string
          fim: string
          funcionario_id: string
          id: string
          inicio: string
          observacao: string | null
          store_id: string
          tipo: Database["public"]["Enums"]["escala_status_dia"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fim: string
          funcionario_id: string
          id?: string
          inicio: string
          observacao?: string | null
          store_id: string
          tipo: Database["public"]["Enums"]["escala_status_dia"]
        }
        Update: {
          created_at?: string
          fim?: string
          funcionario_id?: string
          id?: string
          inicio?: string
          observacao?: string | null
          store_id?: string
          tipo?: Database["public"]["Enums"]["escala_status_dia"]
        }
        Relationships: [
          {
            foreignKeyName: "escala_ausencias_funcionario_id_fkey"
            columns: ["funcionario_id"]
            isOneToOne: false
            referencedRelation: "escala_funcionarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala_ausencias_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_cobertura: {
        Row: {
          departamento: string
          dia_semana: number
          id: string
          minimo: number
          store_id: string
          turno_id: string | null
        }
        ComputedFields: never
        Insert: {
          departamento: string
          dia_semana: number
          id?: string
          minimo?: number
          store_id: string
          turno_id?: string | null
        }
        Update: {
          departamento?: string
          dia_semana?: number
          id?: string
          minimo?: number
          store_id?: string
          turno_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "escala_cobertura_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala_cobertura_turno_id_fkey"
            columns: ["turno_id"]
            isOneToOne: false
            referencedRelation: "escala_turnos"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_config_loja: {
        Row: {
          acordo_compensacao: boolean
          cct_referencia: string | null
          cct_vigencia_fim: string | null
          domingo_folga_cada_semanas: number
          feriado_autorizado_cct: boolean
          horario_funcionamento: NonNullable<Json>
          intervalo_min_minutos: number
          max_dias_consecutivos: number
          preferir_folgas_seguidas: boolean
          regime: Database["public"]["Enums"]["escala_regime"]
          semana_inicia: number
          store_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          acordo_compensacao?: boolean
          cct_referencia?: string | null
          cct_vigencia_fim?: string | null
          domingo_folga_cada_semanas?: number
          feriado_autorizado_cct?: boolean
          horario_funcionamento?: NonNullable<Json>
          intervalo_min_minutos?: number
          max_dias_consecutivos?: number
          preferir_folgas_seguidas?: boolean
          regime?: Database["public"]["Enums"]["escala_regime"]
          semana_inicia?: number
          store_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          acordo_compensacao?: boolean
          cct_referencia?: string | null
          cct_vigencia_fim?: string | null
          domingo_folga_cada_semanas?: number
          feriado_autorizado_cct?: boolean
          horario_funcionamento?: NonNullable<Json>
          intervalo_min_minutos?: number
          max_dias_consecutivos?: number
          preferir_folgas_seguidas?: boolean
          regime?: Database["public"]["Enums"]["escala_regime"]
          semana_inicia?: number
          store_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "escala_config_loja_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_datas: {
        Row: {
          created_at: string
          data: string
          id: string
          loja_abre: boolean
          nome: string
          store_id: string | null
          tipo: Database["public"]["Enums"]["escala_tipo_data"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          id?: string
          loja_abre?: boolean
          nome: string
          store_id?: string | null
          tipo?: Database["public"]["Enums"]["escala_tipo_data"]
        }
        Update: {
          created_at?: string
          data?: string
          id?: string
          loja_abre?: boolean
          nome?: string
          store_id?: string | null
          tipo?: Database["public"]["Enums"]["escala_tipo_data"]
        }
        Relationships: [
          {
            foreignKeyName: "escala_datas_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_funcionarios: {
        Row: {
          admissao: string | null
          aprendiz: boolean
          ativo: boolean
          carga_semanal_contratual: number | null
          cargo: string | null
          celular: string | null
          created_at: string
          data_nascimento: string | null
          departamento: string
          desligamento: string | null
          domingo_quinzenal: boolean
          folga_preferida: number | null
          folgas_preferidas: number[]
          id: string
          matricula: string | null
          nome: string
          store_id: string
          turno_padrao_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admissao?: string | null
          aprendiz?: boolean
          ativo?: boolean
          carga_semanal_contratual?: number | null
          cargo?: string | null
          celular?: string | null
          created_at?: string
          data_nascimento?: string | null
          departamento: string
          desligamento?: string | null
          domingo_quinzenal?: boolean
          folga_preferida?: number | null
          folgas_preferidas?: number[]
          id?: string
          matricula?: string | null
          nome: string
          store_id: string
          turno_padrao_id?: string | null
          updated_at?: string
        }
        Update: {
          admissao?: string | null
          aprendiz?: boolean
          ativo?: boolean
          carga_semanal_contratual?: number | null
          cargo?: string | null
          celular?: string | null
          created_at?: string
          data_nascimento?: string | null
          departamento?: string
          desligamento?: string | null
          domingo_quinzenal?: boolean
          folga_preferida?: number | null
          folgas_preferidas?: number[]
          id?: string
          matricula?: string | null
          nome?: string
          store_id?: string
          turno_padrao_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "escala_funcionarios_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala_funcionarios_turno_padrao_id_fkey"
            columns: ["turno_padrao_id"]
            isOneToOne: false
            referencedRelation: "escala_turnos"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_marcos: {
        Row: {
          base_legal: string | null
          created_at: string
          folgas_semanais: number
          horas_semanais: number
          id: string
          rotulo: string
          store_id: string | null
          vigencia_inicio: string
        }
        ComputedFields: never
        Insert: {
          base_legal?: string | null
          created_at?: string
          folgas_semanais: number
          horas_semanais: number
          id?: string
          rotulo: string
          store_id?: string | null
          vigencia_inicio: string
        }
        Update: {
          base_legal?: string | null
          created_at?: string
          folgas_semanais?: number
          horas_semanais?: number
          id?: string
          rotulo?: string
          store_id?: string | null
          vigencia_inicio?: string
        }
        Relationships: [
          {
            foreignKeyName: "escala_marcos_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_periodos: {
        Row: {
          alertas: number
          ano: number
          created_at: string
          erros: number
          gerado_em: string | null
          gerado_por: string | null
          id: string
          justificativa_publicacao: string | null
          mes: number
          publicado_em: string | null
          publicado_por: string | null
          status: Database["public"]["Enums"]["escala_status_periodo"]
          store_id: string
          updated_at: string
          versao: number
        }
        ComputedFields: never
        Insert: {
          alertas?: number
          ano: number
          created_at?: string
          erros?: number
          gerado_em?: string | null
          gerado_por?: string | null
          id?: string
          justificativa_publicacao?: string | null
          mes: number
          publicado_em?: string | null
          publicado_por?: string | null
          status?: Database["public"]["Enums"]["escala_status_periodo"]
          store_id: string
          updated_at?: string
          versao?: number
        }
        Update: {
          alertas?: number
          ano?: number
          created_at?: string
          erros?: number
          gerado_em?: string | null
          gerado_por?: string | null
          id?: string
          justificativa_publicacao?: string | null
          mes?: number
          publicado_em?: string | null
          publicado_por?: string | null
          status?: Database["public"]["Enums"]["escala_status_periodo"]
          store_id?: string
          updated_at?: string
          versao?: number
        }
        Relationships: [
          {
            foreignKeyName: "escala_periodos_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala_turnos: {
        Row: {
          ativo: boolean
          codigo: string
          cor: string
          created_at: string
          departamento: string | null
          fim: string
          id: string
          inicio: string
          intervalo_min: number
          nome: string | null
          store_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo: string
          cor?: string
          created_at?: string
          departamento?: string | null
          fim: string
          id?: string
          inicio: string
          intervalo_min?: number
          nome?: string | null
          store_id: string
        }
        Update: {
          ativo?: boolean
          codigo?: string
          cor?: string
          created_at?: string
          departamento?: string | null
          fim?: string
          id?: string
          inicio?: string
          intervalo_min?: number
          nome?: string | null
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "escala_turnos_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala2_ausencias: {
        Row: {
          created_at: string
          fim: string
          id: string
          inicio: string
          observacao: string | null
          pessoa_id: string
          store_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fim: string
          id?: string
          inicio: string
          observacao?: string | null
          pessoa_id: string
          store_id: string
          tipo: string
        }
        Update: {
          created_at?: string
          fim?: string
          id?: string
          inicio?: string
          observacao?: string | null
          pessoa_id?: string
          store_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "escala2_ausencias_pessoa_id_fkey"
            columns: ["pessoa_id"]
            isOneToOne: false
            referencedRelation: "escala2_pessoas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala2_ausencias_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala2_dias: {
        Row: {
          data: string
          fim: string | null
          id: string
          inicio: string | null
          intervalo_min: number | null
          manual: boolean
          mes_id: string
          pessoa_id: string
          store_id: string
          tipo: string
          travado: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          data: string
          fim?: string | null
          id?: string
          inicio?: string | null
          intervalo_min?: number | null
          manual?: boolean
          mes_id: string
          pessoa_id: string
          store_id: string
          tipo: string
          travado?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: string
          fim?: string | null
          id?: string
          inicio?: string | null
          intervalo_min?: number | null
          manual?: boolean
          mes_id?: string
          pessoa_id?: string
          store_id?: string
          tipo?: string
          travado?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "escala2_dias_mes_id_fkey"
            columns: ["mes_id"]
            isOneToOne: false
            referencedRelation: "escala2_meses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala2_dias_pessoa_id_fkey"
            columns: ["pessoa_id"]
            isOneToOne: false
            referencedRelation: "escala2_pessoas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escala2_dias_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala2_feriados: {
        Row: {
          created_at: string
          data: string
          id: string
          loja_abre: boolean
          nome: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          id?: string
          loja_abre?: boolean
          nome: string
          store_id: string
        }
        Update: {
          created_at?: string
          data?: string
          id?: string
          loja_abre?: boolean
          nome?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "escala2_feriados_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala2_meses: {
        Row: {
          alertas: number
          ano: number
          created_at: string
          erros: number
          gerada_em: string | null
          gerada_por: string | null
          id: string
          justificativa: string | null
          mes: number
          parecer_ia: string | null
          publicada_em: string | null
          publicada_por: string | null
          status: string
          store_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alertas?: number
          ano: number
          created_at?: string
          erros?: number
          gerada_em?: string | null
          gerada_por?: string | null
          id?: string
          justificativa?: string | null
          mes: number
          parecer_ia?: string | null
          publicada_em?: string | null
          publicada_por?: string | null
          status?: string
          store_id: string
          updated_at?: string
        }
        Update: {
          alertas?: number
          ano?: number
          created_at?: string
          erros?: number
          gerada_em?: string | null
          gerada_por?: string | null
          id?: string
          justificativa?: string | null
          mes?: number
          parecer_ia?: string | null
          publicada_em?: string | null
          publicada_por?: string | null
          status?: string
          store_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "escala2_meses_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala2_pessoas: {
        Row: {
          admissao: string | null
          aprendiz: boolean
          ativo: boolean
          carga_semanal: number | null
          cargo: string | null
          created_at: string
          desligamento: string | null
          domingo_quinzenal: boolean
          folga_fixa: number | null
          id: string
          nascimento: string | null
          nome: string
          setor: string
          store_id: string
          turno: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admissao?: string | null
          aprendiz?: boolean
          ativo?: boolean
          carga_semanal?: number | null
          cargo?: string | null
          created_at?: string
          desligamento?: string | null
          domingo_quinzenal?: boolean
          folga_fixa?: number | null
          id?: string
          nascimento?: string | null
          nome: string
          setor: string
          store_id: string
          turno?: string
          updated_at?: string
        }
        Update: {
          admissao?: string | null
          aprendiz?: boolean
          ativo?: boolean
          carga_semanal?: number | null
          cargo?: string | null
          created_at?: string
          desligamento?: string | null
          domingo_quinzenal?: boolean
          folga_fixa?: number | null
          id?: string
          nascimento?: string | null
          nome?: string
          setor?: string
          store_id?: string
          turno?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "escala2_pessoas_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      escala2_regras: {
        Row: {
          instrucoes_ia: string | null
          regras: NonNullable<Json>
          store_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          instrucoes_ia?: string | null
          regras?: NonNullable<Json>
          store_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          instrucoes_ia?: string | null
          regras?: NonNullable<Json>
          store_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "escala2_regras_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      historico_aplicacao_preco: {
        Row: {
          applied_at: string
          applied_by: string | null
          custo_referencia: number | null
          descricao: string | null
          ean: string | null
          fornecedor: string | null
          id: string
          id_produto: number
          id_usuario_vr: number | null
          margem_meta: number | null
          modo: string
          pesquisa_origem: string | null
          preco_anterior: number | null
          preco_aplicado: number
          preco_pesquisa: number | null
          preco_sugerido: number | null
          propagou_familia: boolean
          qtd_produtos_afetados: number | null
          store_id: string
          vigencia: string | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string
          applied_by?: string | null
          custo_referencia?: number | null
          descricao?: string | null
          ean?: string | null
          fornecedor?: string | null
          id?: string
          id_produto: number
          id_usuario_vr?: number | null
          margem_meta?: number | null
          modo?: string
          pesquisa_origem?: string | null
          preco_anterior?: number | null
          preco_aplicado: number
          preco_pesquisa?: number | null
          preco_sugerido?: number | null
          propagou_familia?: boolean
          qtd_produtos_afetados?: number | null
          store_id: string
          vigencia?: string | null
        }
        Update: {
          applied_at?: string
          applied_by?: string | null
          custo_referencia?: number | null
          descricao?: string | null
          ean?: string | null
          fornecedor?: string | null
          id?: string
          id_produto?: number
          id_usuario_vr?: number | null
          margem_meta?: number | null
          modo?: string
          pesquisa_origem?: string | null
          preco_anterior?: number | null
          preco_aplicado?: number
          preco_pesquisa?: number | null
          preco_sugerido?: number | null
          propagou_familia?: boolean
          qtd_produtos_afetados?: number | null
          store_id?: string
          vigencia?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "historico_aplicacao_preco_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      jornada_checklist_itens: {
        Row: {
          created_at: string
          execucao_id: string
          feito: boolean
          feito_em: string | null
          feito_por: string | null
          id: string
          ordem: number
          texto: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          execucao_id: string
          feito?: boolean
          feito_em?: string | null
          feito_por?: string | null
          id?: string
          ordem?: number
          texto: string
        }
        Update: {
          created_at?: string
          execucao_id?: string
          feito?: boolean
          feito_em?: string | null
          feito_por?: string | null
          id?: string
          ordem?: number
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "jornada_checklist_itens_execucao_id_fkey"
            columns: ["execucao_id"]
            isOneToOne: false
            referencedRelation: "jornada_execucoes"
            referencedColumns: ["id"]
          },
        ]
      }
      jornada_execucoes: {
        Row: {
          avulsa: boolean
          concluida_em: string | null
          created_at: string
          id: string
          iniciada_em: string | null
          observacoes: string | null
          perfil_id: string | null
          periodo_ref: string
          responsavel: string | null
          status: Database["public"]["Enums"]["jornada_status"]
          store_id: string
          template_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avulsa?: boolean
          concluida_em?: string | null
          created_at?: string
          id?: string
          iniciada_em?: string | null
          observacoes?: string | null
          perfil_id?: string | null
          periodo_ref: string
          responsavel?: string | null
          status?: Database["public"]["Enums"]["jornada_status"]
          store_id: string
          template_id: string
          updated_at?: string
        }
        Update: {
          avulsa?: boolean
          concluida_em?: string | null
          created_at?: string
          id?: string
          iniciada_em?: string | null
          observacoes?: string | null
          perfil_id?: string | null
          periodo_ref?: string
          responsavel?: string | null
          status?: Database["public"]["Enums"]["jornada_status"]
          store_id?: string
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jornada_execucoes_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "jornada_perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jornada_execucoes_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jornada_execucoes_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "jornada_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      jornada_perfil_usuario: {
        Row: {
          perfil_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          perfil_id: string
          user_id: string
        }
        Update: {
          perfil_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jornada_perfil_usuario_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "jornada_perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      jornada_perfis: {
        Row: {
          ativo: boolean
          chave: string
          cor: string
          created_at: string
          descricao: string | null
          icone: string
          id: string
          nome: string
          ordem: number
          store_id: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          chave: string
          cor?: string
          created_at?: string
          descricao?: string | null
          icone?: string
          id?: string
          nome: string
          ordem?: number
          store_id?: string | null
        }
        Update: {
          ativo?: boolean
          chave?: string
          cor?: string
          created_at?: string
          descricao?: string | null
          icone?: string
          id?: string
          nome?: string
          ordem?: number
          store_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "jornada_perfis_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      jornada_template_loja: {
        Row: {
          created_at: string
          store_id: string
          template_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          store_id: string
          template_id: string
        }
        Update: {
          created_at?: string
          store_id?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jornada_template_loja_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jornada_template_loja_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "jornada_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      jornada_templates: {
        Row: {
          ativo: boolean
          cadencia: Database["public"]["Enums"]["jornada_cadencia"]
          checklist_padrao: NonNullable<Json>
          created_at: string
          criado_por: string | null
          descricao: string | null
          id: string
          ordem: number
          perfil_id: string
          rota_hub: string | null
          titulo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cadencia: Database["public"]["Enums"]["jornada_cadencia"]
          checklist_padrao?: NonNullable<Json>
          created_at?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          ordem?: number
          perfil_id: string
          rota_hub?: string | null
          titulo: string
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cadencia?: Database["public"]["Enums"]["jornada_cadencia"]
          checklist_padrao?: NonNullable<Json>
          created_at?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          ordem?: number
          perfil_id?: string
          rota_hub?: string | null
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jornada_templates_perfil_id_fkey"
            columns: ["perfil_id"]
            isOneToOne: false
            referencedRelation: "jornada_perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamento_regras_descricao: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          ordem: number
          padrao: string
          store_id: string
          subtipo: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          ordem: number
          padrao: string
          store_id: string
          subtipo: string
          tipo: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          ordem?: number
          padrao?: string
          store_id?: string
          subtipo?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "lancamento_regras_descricao_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamentos: {
        Row: {
          classificacao_manual: boolean
          competencia_ano: number
          competencia_mes: number
          created_at: string
          data: string
          descricao: string | null
          id: string
          id_tipo: number | null
          observacao: string | null
          origem: string
          origem_ref: string | null
          status: string
          store_id: string
          subtipo: string
          tipo: string
          tipo_entrada: string | null
          updated_at: string
          user_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          classificacao_manual?: boolean
          competencia_ano: number
          competencia_mes: number
          created_at?: string
          data?: string
          descricao?: string | null
          id?: string
          id_tipo?: number | null
          observacao?: string | null
          origem?: string
          origem_ref?: string | null
          status?: string
          store_id: string
          subtipo: string
          tipo: string
          tipo_entrada?: string | null
          updated_at?: string
          user_id: string
          valor?: number
        }
        Update: {
          classificacao_manual?: boolean
          competencia_ano?: number
          competencia_mes?: number
          created_at?: string
          data?: string
          descricao?: string | null
          id?: string
          id_tipo?: number | null
          observacao?: string | null
          origem?: string
          origem_ref?: string | null
          status?: string
          store_id?: string
          subtipo?: string
          tipo?: string
          tipo_entrada?: string | null
          updated_at?: string
          user_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      lancamentos_bkp_bom_de_preco_20261230: {
        Row: {
          classificacao_manual: boolean | null
          competencia_ano: number | null
          competencia_mes: number | null
          created_at: string | null
          data: string | null
          descricao: string | null
          id: string | null
          id_tipo: number | null
          observacao: string | null
          origem: string | null
          origem_ref: string | null
          status: string | null
          store_id: string | null
          subtipo: string | null
          tipo: string | null
          tipo_entrada: string | null
          updated_at: string | null
          user_id: string | null
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          classificacao_manual?: boolean | null
          competencia_ano?: number | null
          competencia_mes?: number | null
          created_at?: string | null
          data?: string | null
          descricao?: string | null
          id?: string | null
          id_tipo?: number | null
          observacao?: string | null
          origem?: string | null
          origem_ref?: string | null
          status?: string | null
          store_id?: string | null
          subtipo?: string | null
          tipo?: string | null
          tipo_entrada?: string | null
          updated_at?: string | null
          user_id?: string | null
          valor?: number | null
        }
        Update: {
          classificacao_manual?: boolean | null
          competencia_ano?: number | null
          competencia_mes?: number | null
          created_at?: string | null
          data?: string | null
          descricao?: string | null
          id?: string | null
          id_tipo?: number | null
          observacao?: string | null
          origem?: string | null
          origem_ref?: string | null
          status?: string | null
          store_id?: string | null
          subtipo?: string | null
          tipo?: string | null
          tipo_entrada?: string | null
          updated_at?: string | null
          user_id?: string | null
          valor?: number | null
        }
        Relationships: []
      }
      lancamentos_bkp_sta_izabel_20261006: {
        Row: {
          classificacao_manual: boolean | null
          competencia_ano: number | null
          competencia_mes: number | null
          created_at: string | null
          data: string | null
          descricao: string | null
          id: string | null
          id_tipo: number | null
          observacao: string | null
          origem: string | null
          origem_ref: string | null
          status: string | null
          store_id: string | null
          subtipo: string | null
          tipo: string | null
          tipo_entrada: string | null
          updated_at: string | null
          user_id: string | null
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          classificacao_manual?: boolean | null
          competencia_ano?: number | null
          competencia_mes?: number | null
          created_at?: string | null
          data?: string | null
          descricao?: string | null
          id?: string | null
          id_tipo?: number | null
          observacao?: string | null
          origem?: string | null
          origem_ref?: string | null
          status?: string | null
          store_id?: string | null
          subtipo?: string | null
          tipo?: string | null
          tipo_entrada?: string | null
          updated_at?: string | null
          user_id?: string | null
          valor?: number | null
        }
        Update: {
          classificacao_manual?: boolean | null
          competencia_ano?: number | null
          competencia_mes?: number | null
          created_at?: string | null
          data?: string | null
          descricao?: string | null
          id?: string | null
          id_tipo?: number | null
          observacao?: string | null
          origem?: string | null
          origem_ref?: string | null
          status?: string | null
          store_id?: string | null
          subtipo?: string | null
          tipo?: string | null
          tipo_entrada?: string | null
          updated_at?: string | null
          user_id?: string | null
          valor?: number | null
        }
        Relationships: []
      }
      lista_cega_itens: {
        Row: {
          codproduto: number | null
          contado_em: string
          contado_por: string
          descricao: string | null
          ean: string
          id: number
          qtd_contada: number
          recebimento_id: string
          rodada: number
          seq_vinculado: number | null
          vinculo_websac: string | null
        }
        ComputedFields: never
        Insert: {
          codproduto?: number | null
          contado_em?: string
          contado_por: string
          descricao?: string | null
          ean: string
          id?: number
          qtd_contada: number
          recebimento_id: string
          rodada?: number
          seq_vinculado?: number | null
          vinculo_websac?: string | null
        }
        Update: {
          codproduto?: number | null
          contado_em?: string
          contado_por?: string
          descricao?: string | null
          ean?: string
          id?: number
          qtd_contada?: number
          recebimento_id?: string
          rodada?: number
          seq_vinculado?: number | null
          vinculo_websac?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lista_cega_itens_recebimento_id_fkey"
            columns: ["recebimento_id"]
            isOneToOne: false
            referencedRelation: "recebimentos"
            referencedColumns: ["id"]
          },
        ]
      }
      margens_padrao: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          margem_max: number | null
          margem_min: number | null
          margem_pct: number
          observacao: string | null
          referencia_id: number
          referencia_nome: string | null
          store_id: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          margem_max?: number | null
          margem_min?: number | null
          margem_pct: number
          observacao?: string | null
          referencia_id: number
          referencia_nome?: string | null
          store_id: string
          tipo: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          margem_max?: number | null
          margem_min?: number | null
          margem_pct?: number
          observacao?: string | null
          referencia_id?: number
          referencia_nome?: string | null
          store_id?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "margens_padrao_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_mix: {
        Row: {
          ano: number
          base_trimestre: number
          department: string
          gerado_em: string
          id: string
          mes: number
          meta_mix: number
          pct_reducao: number
          store_id: string
        }
        ComputedFields: never
        Insert: {
          ano: number
          base_trimestre?: number
          department: string
          gerado_em?: string
          id?: string
          mes: number
          meta_mix?: number
          pct_reducao?: number
          store_id: string
        }
        Update: {
          ano?: number
          base_trimestre?: number
          department?: string
          gerado_em?: string
          id?: string
          mes?: number
          meta_mix?: number
          pct_reducao?: number
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_mix_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_taxas: {
        Row: {
          department: string
          id: string
          store_id: string
          tipo: string
          tx_margem: number
          tx_venda: number
          tx_volume: number
        }
        ComputedFields: never
        Insert: {
          department: string
          id?: string
          store_id: string
          tipo: string
          tx_margem?: number
          tx_venda?: number
          tx_volume?: number
        }
        Update: {
          department?: string
          id?: string
          store_id?: string
          tipo?: string
          tx_margem?: number
          tx_venda?: number
          tx_volume?: number
        }
        Relationships: [
          {
            foreignKeyName: "meta_taxas_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      mix_base_12m: {
        Row: {
          atualizado_em: string
          descricao: string | null
          dias: number
          ean: string
          grupo: string
          ini_acum: number
          lucro: number
          secao: string
          store_id: string
          venda_secao: number
          vendas: number
          volume: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          descricao?: string | null
          dias: number
          ean: string
          grupo?: string
          ini_acum: number
          lucro: number
          secao?: string
          store_id: string
          venda_secao: number
          vendas: number
          volume: number
        }
        Update: {
          atualizado_em?: string
          descricao?: string | null
          dias?: number
          ean?: string
          grupo?: string
          ini_acum?: number
          lucro?: number
          secao?: string
          store_id?: string
          venda_secao?: number
          vendas?: number
          volume?: number
        }
        Relationships: [
          {
            foreignKeyName: "mix_base_12m_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      mix_cadastro: {
        Row: {
          codigo: string
          descricao: string | null
          ean: string
          grupo: string
          secao: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          descricao?: string | null
          ean: string
          grupo?: string
          secao?: string
          store_id: string
        }
        Update: {
          codigo?: string
          descricao?: string | null
          ean?: string
          grupo?: string
          secao?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mix_cadastro_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      ncm_referencia: {
        Row: {
          atualizada_em: string
          ean: string
          ncm: string
          qtd: number
        }
        ComputedFields: never
        Insert: {
          atualizada_em?: string
          ean: string
          ncm: string
          qtd: number
        }
        Update: {
          atualizada_em?: string
          ean?: string
          ncm?: string
          qtd?: number
        }
        Relationships: []
      }
      ncm_referencia_loja: {
        Row: {
          atualizada_em: string
          cadastro: string
          codigo: string
          ean: string
          lido_em: string | null
          ncm: string | null
          store_id: string
        }
        ComputedFields: never
        Insert: {
          atualizada_em?: string
          cadastro: string
          codigo?: string
          ean: string
          lido_em?: string | null
          ncm?: string | null
          store_id: string
        }
        Update: {
          atualizada_em?: string
          cadastro?: string
          codigo?: string
          ean?: string
          lido_em?: string | null
          ncm?: string | null
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ncm_referencia_loja_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      overpricing_campanhas: {
        Row: {
          aprovado_em: string | null
          aprovado_nome: string | null
          aprovado_por: string | null
          cancelado_em: string | null
          cancelado_por: string | null
          created_at: string
          data_fim: string
          data_inicio: string
          descricao: string | null
          executando_ate: string | null
          falhas_seguidas: number
          id: string
          nome: string
          regra_retorno: string
          responsavel: string | null
          responsavel_nome: string | null
          status: string
          store_id: string
          tipo_reajuste: string
          ultima_execucao: string | null
          ultimo_erro: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aprovado_em?: string | null
          aprovado_nome?: string | null
          aprovado_por?: string | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          created_at?: string
          data_fim: string
          data_inicio: string
          descricao?: string | null
          executando_ate?: string | null
          falhas_seguidas?: number
          id?: string
          nome: string
          regra_retorno?: string
          responsavel?: string | null
          responsavel_nome?: string | null
          status?: string
          store_id: string
          tipo_reajuste?: string
          ultima_execucao?: string | null
          ultimo_erro?: string | null
          updated_at?: string
        }
        Update: {
          aprovado_em?: string | null
          aprovado_nome?: string | null
          aprovado_por?: string | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          created_at?: string
          data_fim?: string
          data_inicio?: string
          descricao?: string | null
          executando_ate?: string | null
          falhas_seguidas?: number
          id?: string
          nome?: string
          regra_retorno?: string
          responsavel?: string | null
          responsavel_nome?: string | null
          status?: string
          store_id?: string
          tipo_reajuste?: string
          ultima_execucao?: string | null
          ultimo_erro?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "overpricing_campanhas_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      overpricing_config: {
        Row: {
          etiqueta_eletronica: boolean
          gravacao_habilitada: boolean
          hora_programacao: number
          limite_reajuste_pct: number
          margem_maxima_pct: number | null
          margem_minima_pct: number | null
          produtos_protegidos: string[]
          reajuste_curva: NonNullable<Json>
          store_id: string
          updated_at: string
          updated_by: string | null
          vr_usuario_lote: number | null
          vr_usuario_nome: string | null
        }
        ComputedFields: never
        Insert: {
          etiqueta_eletronica?: boolean
          gravacao_habilitada?: boolean
          hora_programacao?: number
          limite_reajuste_pct?: number
          margem_maxima_pct?: number | null
          margem_minima_pct?: number | null
          produtos_protegidos?: string[]
          reajuste_curva?: NonNullable<Json>
          store_id: string
          updated_at?: string
          updated_by?: string | null
          vr_usuario_lote?: number | null
          vr_usuario_nome?: string | null
        }
        Update: {
          etiqueta_eletronica?: boolean
          gravacao_habilitada?: boolean
          hora_programacao?: number
          limite_reajuste_pct?: number
          margem_maxima_pct?: number | null
          margem_minima_pct?: number | null
          produtos_protegidos?: string[]
          reajuste_curva?: NonNullable<Json>
          store_id?: string
          updated_at?: string
          updated_by?: string | null
          vr_usuario_lote?: number | null
          vr_usuario_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "overpricing_config_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      overpricing_eventos: {
        Row: {
          campanha_id: string | null
          campanha_nome: string | null
          codigo: string | null
          created_at: string
          detalhe: NonNullable<Json>
          id: number
          mensagem: string | null
          store_id: string
          tipo: string
          usuario: string | null
          usuario_nome: string | null
        }
        ComputedFields: never
        Insert: {
          campanha_id?: string | null
          campanha_nome?: string | null
          codigo?: string | null
          created_at?: string
          detalhe?: NonNullable<Json>
          id?: number
          mensagem?: string | null
          store_id: string
          tipo: string
          usuario?: string | null
          usuario_nome?: string | null
        }
        Update: {
          campanha_id?: string | null
          campanha_nome?: string | null
          codigo?: string | null
          created_at?: string
          detalhe?: NonNullable<Json>
          id?: number
          mensagem?: string | null
          store_id?: string
          tipo?: string
          usuario?: string | null
          usuario_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "overpricing_eventos_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "overpricing_campanhas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overpricing_eventos_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      overpricing_itens: {
        Row: {
          campanha_id: string
          codigo: string
          conferido_em: string | null
          confirmado_em: string | null
          curva: string | null
          custo: number | null
          descricao: string | null
          ean: string | null
          encerrado_em: string | null
          familia: string | null
          id: string
          id_familia: string | null
          m1: string | null
          m2: string | null
          m3: string | null
          observacao: string | null
          preco_erp_antes: number | null
          preco_erp_ultimo: number | null
          preco_original: number
          preco_programado: number
          preco_retorno_aplicado: number | null
          preco_retorno_definido: number | null
          programado_em: string | null
          retorno_programado_em: string | null
          status: string
          store_id: string
          tentativas: number
        }
        ComputedFields: never
        Insert: {
          campanha_id: string
          codigo: string
          conferido_em?: string | null
          confirmado_em?: string | null
          curva?: string | null
          custo?: number | null
          descricao?: string | null
          ean?: string | null
          encerrado_em?: string | null
          familia?: string | null
          id?: string
          id_familia?: string | null
          m1?: string | null
          m2?: string | null
          m3?: string | null
          observacao?: string | null
          preco_erp_antes?: number | null
          preco_erp_ultimo?: number | null
          preco_original: number
          preco_programado: number
          preco_retorno_aplicado?: number | null
          preco_retorno_definido?: number | null
          programado_em?: string | null
          retorno_programado_em?: string | null
          status?: string
          store_id: string
          tentativas?: number
        }
        Update: {
          campanha_id?: string
          codigo?: string
          conferido_em?: string | null
          confirmado_em?: string | null
          curva?: string | null
          custo?: number | null
          descricao?: string | null
          ean?: string | null
          encerrado_em?: string | null
          familia?: string | null
          id?: string
          id_familia?: string | null
          m1?: string | null
          m2?: string | null
          m3?: string | null
          observacao?: string | null
          preco_erp_antes?: number | null
          preco_erp_ultimo?: number | null
          preco_original?: number
          preco_programado?: number
          preco_retorno_aplicado?: number | null
          preco_retorno_definido?: number | null
          programado_em?: string | null
          retorno_programado_em?: string | null
          status?: string
          store_id?: string
          tentativas?: number
        }
        Relationships: [
          {
            foreignKeyName: "overpricing_itens_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "overpricing_campanhas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overpricing_itens_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      painel_mensal: {
        Row: {
          ano: number
          atualizado_em: string
          dados: NonNullable<Json>
          id: string
          mes: number
          store_id: string
        }
        ComputedFields: never
        Insert: {
          ano: number
          atualizado_em?: string
          dados?: NonNullable<Json>
          id?: string
          mes: number
          store_id: string
        }
        Update: {
          ano?: number
          atualizado_em?: string
          dados?: NonNullable<Json>
          id?: string
          mes?: number
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "painel_mensal_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      painel_periodo_cache: {
        Row: {
          ate: string
          atualizado_em: string
          dados: NonNullable<Json>
          de: string
          departamento: string
          relatorio: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          ate: string
          atualizado_em?: string
          dados: NonNullable<Json>
          de: string
          departamento?: string
          relatorio: string
          store_id: string
        }
        Update: {
          ate?: string
          atualizado_em?: string
          dados?: NonNullable<Json>
          de?: string
          departamento?: string
          relatorio?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "painel_periodo_cache_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      plataformas_detectadas: {
        Row: {
          coletor_disponivel: boolean
          corrigida_manualmente: boolean
          detectada_em: string
          evidencia: string | null
          host: string
          id: string
          plataforma: string
          plataforma_corrigida: string | null
          provedor: string | null
          site_concorrente_id: string | null
          suporta_regiao: boolean
        }
        ComputedFields: never
        Insert: {
          coletor_disponivel?: boolean
          corrigida_manualmente?: boolean
          detectada_em?: string
          evidencia?: string | null
          host: string
          id?: string
          plataforma: string
          plataforma_corrigida?: string | null
          provedor?: string | null
          site_concorrente_id?: string | null
          suporta_regiao?: boolean
        }
        Update: {
          coletor_disponivel?: boolean
          corrigida_manualmente?: boolean
          detectada_em?: string
          evidencia?: string | null
          host?: string
          id?: string
          plataforma?: string
          plataforma_corrigida?: string | null
          provedor?: string | null
          site_concorrente_id?: string | null
          suporta_regiao?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "plataformas_detectadas_site_concorrente_id_fkey"
            columns: ["site_concorrente_id"]
            isOneToOne: false
            referencedRelation: "sites_concorrentes"
            referencedColumns: ["id"]
          },
        ]
      }
      precos_concorrente: {
        Row: {
          arvore_categoria: string | null
          categoria: string | null
          cep_referencia: string | null
          colecoes: string[] | null
          coletado_em: string
          concorrente_id: string | null
          created_at: string
          disponivel: boolean
          ean: string | null
          em_promocao: boolean
          id: string
          imagem_url: string | null
          job_id: string | null
          lojista: string | null
          marca: string | null
          nome: string | null
          preco: number | null
          preco_auditoria: number | null
          preco_de: number | null
          produto_id: string | null
          promocao_multipla: string[] | null
          region_id: string | null
          sales_channel: number
          seller_id: string | null
          seller_nome: string | null
          site_concorrente_id: string | null
          sku: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          arvore_categoria?: string | null
          categoria?: string | null
          cep_referencia?: string | null
          colecoes?: string[] | null
          coletado_em?: string
          concorrente_id?: string | null
          created_at?: string
          disponivel?: boolean
          ean?: string | null
          em_promocao?: boolean
          id?: string
          imagem_url?: string | null
          job_id?: string | null
          lojista?: string | null
          marca?: string | null
          nome?: string | null
          preco?: number | null
          preco_auditoria?: number | null
          preco_de?: number | null
          produto_id?: string | null
          promocao_multipla?: string[] | null
          region_id?: string | null
          sales_channel?: number
          seller_id?: string | null
          seller_nome?: string | null
          site_concorrente_id?: string | null
          sku: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          arvore_categoria?: string | null
          categoria?: string | null
          cep_referencia?: string | null
          colecoes?: string[] | null
          coletado_em?: string
          concorrente_id?: string | null
          created_at?: string
          disponivel?: boolean
          ean?: string | null
          em_promocao?: boolean
          id?: string
          imagem_url?: string | null
          job_id?: string | null
          lojista?: string | null
          marca?: string | null
          nome?: string | null
          preco?: number | null
          preco_auditoria?: number | null
          preco_de?: number | null
          produto_id?: string | null
          promocao_multipla?: string[] | null
          region_id?: string | null
          sales_channel?: number
          seller_id?: string | null
          seller_nome?: string | null
          site_concorrente_id?: string | null
          sku?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "precos_concorrente_concorrente_id_fkey"
            columns: ["concorrente_id"]
            isOneToOne: false
            referencedRelation: "concorrentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "precos_concorrente_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "scrape_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "precos_concorrente_site_concorrente_id_fkey"
            columns: ["site_concorrente_id"]
            isOneToOne: false
            referencedRelation: "sites_concorrentes"
            referencedColumns: ["id"]
          },
        ]
      }
      premiacao_config: {
        Row: {
          atingimento_minimo: number
          comprador: NonNullable<Json>
          created_at: string
          foto_arrecadacao: string | null
          foto_cabecalho: string | null
          foto_faturamento: string | null
          foto_mix: string | null
          foto_rodape: string | null
          foto_volume: string | null
          fotos_departamentos: NonNullable<Json>
          id: string
          mostrar_valores: boolean
          peso_arrecadacao: number
          peso_faturamento: number
          peso_mix: number
          peso_volume: number
          store_id: string
          updated_at: string
          valor_premiacao: number
          valores_departamentos: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          atingimento_minimo?: number
          comprador?: NonNullable<Json>
          created_at?: string
          foto_arrecadacao?: string | null
          foto_cabecalho?: string | null
          foto_faturamento?: string | null
          foto_mix?: string | null
          foto_rodape?: string | null
          foto_volume?: string | null
          fotos_departamentos?: NonNullable<Json>
          id?: string
          mostrar_valores?: boolean
          peso_arrecadacao?: number
          peso_faturamento?: number
          peso_mix?: number
          peso_volume?: number
          store_id: string
          updated_at?: string
          valor_premiacao?: number
          valores_departamentos?: NonNullable<Json>
        }
        Update: {
          atingimento_minimo?: number
          comprador?: NonNullable<Json>
          created_at?: string
          foto_arrecadacao?: string | null
          foto_cabecalho?: string | null
          foto_faturamento?: string | null
          foto_mix?: string | null
          foto_rodape?: string | null
          foto_volume?: string | null
          fotos_departamentos?: NonNullable<Json>
          id?: string
          mostrar_valores?: boolean
          peso_arrecadacao?: number
          peso_faturamento?: number
          peso_mix?: number
          peso_volume?: number
          store_id?: string
          updated_at?: string
          valor_premiacao?: number
          valores_departamentos?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "premiacao_config_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_tributario_config: {
        Row: {
          config: NonNullable<Json>
          store_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          store_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          store_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pricing_tributario_config_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos: {
        Row: {
          categoria: string | null
          codigo_interno: string | null
          created_at: string
          descricao: string
          ean: string | null
          id: string
          imagem_url: string | null
          preco_regular: number | null
          secao: string | null
          subcategoria: string | null
          unidade: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          codigo_interno?: string | null
          created_at?: string
          descricao: string
          ean?: string | null
          id?: string
          imagem_url?: string | null
          preco_regular?: number | null
          secao?: string | null
          subcategoria?: string | null
          unidade?: string
          updated_at?: string
        }
        Update: {
          categoria?: string | null
          codigo_interno?: string | null
          created_at?: string
          descricao?: string
          ean?: string | null
          id?: string
          imagem_url?: string | null
          preco_regular?: number | null
          secao?: string | null
          subcategoria?: string | null
          unidade?: string
          updated_at?: string
        }
        Relationships: []
      }
      produtos_descricao_encarte: {
        Row: {
          codigo: string
          descricao: string
          id: string
          store_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          codigo: string
          descricao: string
          id?: string
          store_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          codigo?: string
          descricao?: string
          id?: string
          store_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "produtos_descricao_encarte_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos_fora_mix: {
        Row: {
          categoria: string
          codigo: string
          created_at: string
          descricao: string
          ean: string
          id: string
          produto_chave: string
          store_id: string
          user_id: string
          user_nome: string | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          codigo?: string
          created_at?: string
          descricao: string
          ean?: string
          id?: string
          produto_chave: string
          store_id: string
          user_id: string
          user_nome?: string | null
        }
        Update: {
          categoria?: string
          codigo?: string
          created_at?: string
          descricao?: string
          ean?: string
          id?: string
          produto_chave?: string
          store_id?: string
          user_id?: string
          user_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "produtos_fora_mix_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos_gestao_cientes: {
        Row: {
          categoria: string
          codigo: string
          created_at: string
          descricao: string
          ean: string
          id: string
          mes: string
          produto_chave: string
          store_id: string
          tipo: string
          user_id: string
          user_nome: string | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          codigo?: string
          created_at?: string
          descricao: string
          ean?: string
          id?: string
          mes: string
          produto_chave: string
          store_id: string
          tipo: string
          user_id?: string
          user_nome?: string | null
        }
        Update: {
          categoria?: string
          codigo?: string
          created_at?: string
          descricao?: string
          ean?: string
          id?: string
          mes?: string
          produto_chave?: string
          store_id?: string
          tipo?: string
          user_id?: string
          user_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "produtos_gestao_cientes_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos_gestao_cotacoes: {
        Row: {
          categoria: string
          codigo: string
          created_at: string
          data_envio: string
          descricao: string
          ean: string
          estoque: number | null
          id: string
          media_vol: number | null
          mes: string
          produto_chave: string
          store_id: string
          tipo: string
          user_id: string
          user_nome: string | null
          vr_data: string | null
          vr_enviado_em: string | null
          vr_senha: number | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          codigo?: string
          created_at?: string
          data_envio?: string
          descricao: string
          ean?: string
          estoque?: number | null
          id?: string
          media_vol?: number | null
          mes: string
          produto_chave: string
          store_id: string
          tipo: string
          user_id?: string
          user_nome?: string | null
          vr_data?: string | null
          vr_enviado_em?: string | null
          vr_senha?: number | null
        }
        Update: {
          categoria?: string
          codigo?: string
          created_at?: string
          data_envio?: string
          descricao?: string
          ean?: string
          estoque?: number | null
          id?: string
          media_vol?: number | null
          mes?: string
          produto_chave?: string
          store_id?: string
          tipo?: string
          user_id?: string
          user_nome?: string | null
          vr_data?: string | null
          vr_enviado_em?: string | null
          vr_senha?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "produtos_gestao_cotacoes_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          blocked: boolean
          created_at: string
          full_name: string | null
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blocked?: boolean
          created_at?: string
          full_name?: string | null
          id?: string
          user_id: string
        }
        Update: {
          blocked?: boolean
          created_at?: string
          full_name?: string | null
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      recebimento_config: {
        Row: {
          atualizado_em: string
          dias_max_emissao: number
          entrada_automatica: boolean
          exigir_pedido: boolean
          recontagens: number
          store_id: string
          tolerancia_prazo: number
          tolerancia_preco: number
          tolerancia_qtd: number
          usa_pedido: boolean
          xml_origem: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          dias_max_emissao?: number
          entrada_automatica?: boolean
          exigir_pedido?: boolean
          recontagens?: number
          store_id: string
          tolerancia_prazo?: number
          tolerancia_preco?: number
          tolerancia_qtd?: number
          usa_pedido?: boolean
          xml_origem?: string
        }
        Update: {
          atualizado_em?: string
          dias_max_emissao?: number
          entrada_automatica?: boolean
          exigir_pedido?: boolean
          recontagens?: number
          store_id?: string
          tolerancia_prazo?: number
          tolerancia_preco?: number
          tolerancia_qtd?: number
          usa_pedido?: boolean
          xml_origem?: string
        }
        Relationships: [
          {
            foreignKeyName: "recebimento_config_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      recebimento_criterios: {
        Row: {
          avaliado_em: string
          ciente_em: string | null
          ciente_por: string | null
          criterio: number
          detalhe: Json | null
          justificativa: string | null
          nome: string
          recebimento_id: string
          resultado: string
        }
        ComputedFields: never
        Insert: {
          avaliado_em?: string
          ciente_em?: string | null
          ciente_por?: string | null
          criterio: number
          detalhe?: Json | null
          justificativa?: string | null
          nome: string
          recebimento_id: string
          resultado: string
        }
        Update: {
          avaliado_em?: string
          ciente_em?: string | null
          ciente_por?: string | null
          criterio?: number
          detalhe?: Json | null
          justificativa?: string | null
          nome?: string
          recebimento_id?: string
          resultado?: string
        }
        Relationships: [
          {
            foreignKeyName: "recebimento_criterios_recebimento_id_fkey"
            columns: ["recebimento_id"]
            isOneToOne: false
            referencedRelation: "recebimentos"
            referencedColumns: ["id"]
          },
        ]
      }
      recebimento_eventos: {
        Row: {
          criado_em: string
          detalhe: Json | null
          evento: string
          id: number
          recebimento_id: string
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          detalhe?: Json | null
          evento: string
          id?: number
          recebimento_id: string
          usuario_id?: string | null
        }
        Update: {
          criado_em?: string
          detalhe?: Json | null
          evento?: string
          id?: number
          recebimento_id?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recebimento_eventos_recebimento_id_fkey"
            columns: ["recebimento_id"]
            isOneToOne: false
            referencedRelation: "recebimentos"
            referencedColumns: ["id"]
          },
        ]
      }
      recebimento_itens: {
        Row: {
          codproduto: number | null
          cprod: string | null
          descricao_produto: string | null
          descricao_xml: string | null
          ean: string | null
          eans_cadastro: string | null
          fator: number
          id: number
          preco_pedido: number | null
          preco_xml: number | null
          qtd_pedido: number | null
          qtd_unidades: number | null
          qtd_xml: number
          recebimento_id: string
          ref_cadastro: string | null
          seq_xml: number
          situacao_pedido: string | null
          un_xml: string | null
        }
        ComputedFields: never
        Insert: {
          codproduto?: number | null
          cprod?: string | null
          descricao_produto?: string | null
          descricao_xml?: string | null
          ean?: string | null
          eans_cadastro?: string | null
          fator?: number
          id?: number
          preco_pedido?: number | null
          preco_xml?: number | null
          qtd_pedido?: number | null
          qtd_unidades?: never
          qtd_xml: number
          recebimento_id: string
          ref_cadastro?: string | null
          seq_xml: number
          situacao_pedido?: string | null
          un_xml?: string | null
        }
        Update: {
          codproduto?: number | null
          cprod?: string | null
          descricao_produto?: string | null
          descricao_xml?: string | null
          ean?: string | null
          eans_cadastro?: string | null
          fator?: number
          id?: number
          preco_pedido?: number | null
          preco_xml?: number | null
          qtd_pedido?: number | null
          qtd_unidades?: never
          qtd_xml?: number
          recebimento_id?: string
          ref_cadastro?: string | null
          seq_xml?: number
          situacao_pedido?: string | null
          un_xml?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recebimento_itens_recebimento_id_fkey"
            columns: ["recebimento_id"]
            isOneToOne: false
            referencedRelation: "recebimentos"
            referencedColumns: ["id"]
          },
        ]
      }
      recebimentos: {
        Row: {
          atualizado_em: string
          chave: string
          cnpj_emitente: string | null
          codfornec: number | null
          data_emissao: string | null
          entrada_confirmada_em: string | null
          entrada_iniciada_em: string | null
          estado: string
          id: string
          idnfeestabelec: number | null
          idnotafiscal_entrada: number | null
          iniciado_em: string
          iniciado_por: string | null
          justificativa: string | null
          liberado_em: string | null
          liberado_por: string | null
          nome_emitente: string | null
          numero_nf: number | null
          numpedido: number | null
          pedido_origem: string | null
          serie: string | null
          store_id: string
          total_nf: number | null
          xml_nfe: string | null
          xml_resumo: Json | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          chave: string
          cnpj_emitente?: string | null
          codfornec?: number | null
          data_emissao?: string | null
          entrada_confirmada_em?: string | null
          entrada_iniciada_em?: string | null
          estado?: string
          id?: string
          idnfeestabelec?: number | null
          idnotafiscal_entrada?: number | null
          iniciado_em?: string
          iniciado_por?: string | null
          justificativa?: string | null
          liberado_em?: string | null
          liberado_por?: string | null
          nome_emitente?: string | null
          numero_nf?: number | null
          numpedido?: number | null
          pedido_origem?: string | null
          serie?: string | null
          store_id: string
          total_nf?: number | null
          xml_nfe?: string | null
          xml_resumo?: Json | null
        }
        Update: {
          atualizado_em?: string
          chave?: string
          cnpj_emitente?: string | null
          codfornec?: number | null
          data_emissao?: string | null
          entrada_confirmada_em?: string | null
          entrada_iniciada_em?: string | null
          estado?: string
          id?: string
          idnfeestabelec?: number | null
          idnotafiscal_entrada?: number | null
          iniciado_em?: string
          iniciado_por?: string | null
          justificativa?: string | null
          liberado_em?: string | null
          liberado_por?: string | null
          nome_emitente?: string | null
          numero_nf?: number | null
          numpedido?: number | null
          pedido_origem?: string | null
          serie?: string | null
          store_id?: string
          total_nf?: number | null
          xml_nfe?: string | null
          xml_resumo?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "recebimentos_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      rede_metricas_mensais: {
        Row: {
          arrecadacao: number
          atualizado_em: string
          cmv: number
          compras: number
          cupons: number
          faturamento: number
          margem_pct: number | null
          mes: string
          pct_compras_vendas: number | null
          store_id: string
          ticket_medio: number | null
          volume: number
        }
        ComputedFields: never
        Insert: {
          arrecadacao?: number
          atualizado_em?: string
          cmv?: number
          compras?: number
          cupons?: number
          faturamento?: number
          margem_pct?: number | null
          mes: string
          pct_compras_vendas?: number | null
          store_id: string
          ticket_medio?: number | null
          volume?: number
        }
        Update: {
          arrecadacao?: number
          atualizado_em?: string
          cmv?: number
          compras?: number
          cupons?: number
          faturamento?: number
          margem_pct?: number | null
          mes?: string
          pct_compras_vendas?: number | null
          store_id?: string
          ticket_medio?: number | null
          volume?: number
        }
        Relationships: [
          {
            foreignKeyName: "rede_metricas_mensais_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      relatorio_cache: {
        Row: {
          ajuste_manual: boolean
          atualizado_em: string
          dados: NonNullable<Json>
          fim: string | null
          id: number
          linhas: number
          origem: string
          params: NonNullable<Json>
          params_chave: string
          relatorio: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          ajuste_manual?: boolean
          atualizado_em?: string
          dados?: NonNullable<Json>
          fim?: string | null
          id?: number
          linhas?: number
          origem?: string
          params?: NonNullable<Json>
          params_chave: string
          relatorio: string
          store_id: string
        }
        Update: {
          ajuste_manual?: boolean
          atualizado_em?: string
          dados?: NonNullable<Json>
          fim?: string | null
          id?: number
          linhas?: number
          origem?: string
          params?: NonNullable<Json>
          params_chave?: string
          relatorio?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "relatorio_cache_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      saas_config: {
        Row: {
          categoria: string
          chave: string
          created_at: string
          descricao: string | null
          id: string
          opcoes: Json | null
          tipo: string
          updated_at: string
          valor: string | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          chave: string
          created_at?: string
          descricao?: string | null
          id?: string
          opcoes?: Json | null
          tipo?: string
          updated_at?: string
          valor?: string | null
        }
        Update: {
          categoria?: string
          chave?: string
          created_at?: string
          descricao?: string | null
          id?: string
          opcoes?: Json | null
          tipo?: string
          updated_at?: string
          valor?: string | null
        }
        Relationships: []
      }
      scrape_jobs: {
        Row: {
          categorias_erro: NonNullable<Json>
          categorias_incompletas: Json | null
          cep_referencia: string | null
          competitor_name: string | null
          competitor_url: string
          concorrente_id: string | null
          created_at: string
          error_message: string | null
          fila: NonNullable<Json>
          finished_at: string | null
          firecrawl_crawl_id: string | null
          host: string | null
          id: string
          log_lines: Json | null
          lojista_detectado: string | null
          pages_crawled: number | null
          products_found: number | null
          products_json: Json | null
          progress_pct: number | null
          rate_limit_hits: number | null
          region_id: string | null
          sales_channel: number | null
          seller_esperado: string | null
          site_concorrente_id: string | null
          skus_indisponiveis: number | null
          skus_sem_ean: number | null
          skus_validos: number | null
          status: string
          total_pages: number | null
          total_urls_found: number | null
          ultima_atividade: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categorias_erro?: NonNullable<Json>
          categorias_incompletas?: Json | null
          cep_referencia?: string | null
          competitor_name?: string | null
          competitor_url: string
          concorrente_id?: string | null
          created_at?: string
          error_message?: string | null
          fila?: NonNullable<Json>
          finished_at?: string | null
          firecrawl_crawl_id?: string | null
          host?: string | null
          id?: string
          log_lines?: Json | null
          lojista_detectado?: string | null
          pages_crawled?: number | null
          products_found?: number | null
          products_json?: Json | null
          progress_pct?: number | null
          rate_limit_hits?: number | null
          region_id?: string | null
          sales_channel?: number | null
          seller_esperado?: string | null
          site_concorrente_id?: string | null
          skus_indisponiveis?: number | null
          skus_sem_ean?: number | null
          skus_validos?: number | null
          status?: string
          total_pages?: number | null
          total_urls_found?: number | null
          ultima_atividade?: string | null
          updated_at?: string
        }
        Update: {
          categorias_erro?: NonNullable<Json>
          categorias_incompletas?: Json | null
          cep_referencia?: string | null
          competitor_name?: string | null
          competitor_url?: string
          concorrente_id?: string | null
          created_at?: string
          error_message?: string | null
          fila?: NonNullable<Json>
          finished_at?: string | null
          firecrawl_crawl_id?: string | null
          host?: string | null
          id?: string
          log_lines?: Json | null
          lojista_detectado?: string | null
          pages_crawled?: number | null
          products_found?: number | null
          products_json?: Json | null
          progress_pct?: number | null
          rate_limit_hits?: number | null
          region_id?: string | null
          sales_channel?: number | null
          seller_esperado?: string | null
          site_concorrente_id?: string | null
          skus_indisponiveis?: number | null
          skus_sem_ean?: number | null
          skus_validos?: number | null
          status?: string
          total_pages?: number | null
          total_urls_found?: number | null
          ultima_atividade?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scrape_jobs_concorrente_id_fkey"
            columns: ["concorrente_id"]
            isOneToOne: false
            referencedRelation: "concorrentes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scrape_jobs_site_concorrente_id_fkey"
            columns: ["site_concorrente_id"]
            isOneToOne: false
            referencedRelation: "sites_concorrentes"
            referencedColumns: ["id"]
          },
        ]
      }
      site_content: {
        Row: {
          data: NonNullable<Json>
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          id: string
          updated_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      sites_concorrentes: {
        Row: {
          ativo: boolean
          cep_referencia: string
          coletor_disponivel: boolean
          created_at: string
          deteccao_evidencia: string | null
          host: string
          id: string
          loja_externa_id: string | null
          loja_externa_param: string | null
          nome: string
          plataforma: string
          praca_esperada: string | null
          provedor: string | null
          region_id: string | null
          sc: number
          status_ultima_coleta: string | null
          ultima_coleta: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          cep_referencia?: string
          coletor_disponivel?: boolean
          created_at?: string
          deteccao_evidencia?: string | null
          host: string
          id?: string
          loja_externa_id?: string | null
          loja_externa_param?: string | null
          nome: string
          plataforma?: string
          praca_esperada?: string | null
          provedor?: string | null
          region_id?: string | null
          sc?: number
          status_ultima_coleta?: string | null
          ultima_coleta?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          cep_referencia?: string
          coletor_disponivel?: boolean
          created_at?: string
          deteccao_evidencia?: string | null
          host?: string
          id?: string
          loja_externa_id?: string | null
          loja_externa_param?: string | null
          nome?: string
          plataforma?: string
          praca_esperada?: string | null
          provedor?: string | null
          region_id?: string | null
          sc?: number
          status_ultima_coleta?: string | null
          ultima_coleta?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      store_daily_metrics: {
        Row: {
          ajustes_manuais: NonNullable<Json>
          created_at: string
          date: string
          department: string
          dia_ativo: boolean
          id: string
          meta_base_margem_pct: number | null
          meta_base_mix: number | null
          meta_base_vendas: number | null
          meta_base_volume: number | null
          meta_lucro: number | null
          meta_margem_pct: number | null
          meta_mix: number | null
          meta_vendas: number | null
          meta_volume: number | null
          projecao_lucro: number | null
          projecao_margem_pct: number | null
          projecao_mix: number | null
          projecao_vendas: number | null
          projecao_volume: number | null
          realizado_lucro: number | null
          realizado_margem_pct: number | null
          realizado_mix: number | null
          realizado_vendas: number | null
          realizado_volume: number | null
          store_id: string
          tipo_dia: string
        }
        ComputedFields: never
        Insert: {
          ajustes_manuais?: NonNullable<Json>
          created_at?: string
          date: string
          department: string
          dia_ativo?: boolean
          id?: string
          meta_base_margem_pct?: number | null
          meta_base_mix?: number | null
          meta_base_vendas?: number | null
          meta_base_volume?: number | null
          meta_lucro?: number | null
          meta_margem_pct?: number | null
          meta_mix?: number | null
          meta_vendas?: number | null
          meta_volume?: number | null
          projecao_lucro?: number | null
          projecao_margem_pct?: number | null
          projecao_mix?: number | null
          projecao_vendas?: number | null
          projecao_volume?: number | null
          realizado_lucro?: number | null
          realizado_margem_pct?: number | null
          realizado_mix?: number | null
          realizado_vendas?: number | null
          realizado_volume?: number | null
          store_id: string
          tipo_dia?: string
        }
        Update: {
          ajustes_manuais?: NonNullable<Json>
          created_at?: string
          date?: string
          department?: string
          dia_ativo?: boolean
          id?: string
          meta_base_margem_pct?: number | null
          meta_base_mix?: number | null
          meta_base_vendas?: number | null
          meta_base_volume?: number | null
          meta_lucro?: number | null
          meta_margem_pct?: number | null
          meta_mix?: number | null
          meta_vendas?: number | null
          meta_volume?: number | null
          projecao_lucro?: number | null
          projecao_margem_pct?: number | null
          projecao_mix?: number | null
          projecao_vendas?: number | null
          projecao_volume?: number | null
          realizado_lucro?: number | null
          realizado_margem_pct?: number | null
          realizado_mix?: number | null
          realizado_vendas?: number | null
          realizado_volume?: number | null
          store_id?: string
          tipo_dia?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_daily_metrics_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_department_metrics: {
        Row: {
          created_at: string
          department: string
          faturamento: number | null
          faturamento_promocao: number | null
          id: string
          margem: number | null
          month: number
          store_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department: string
          faturamento?: number | null
          faturamento_promocao?: number | null
          id?: string
          margem?: number | null
          month: number
          store_id: string
          year: number
        }
        Update: {
          created_at?: string
          department?: string
          faturamento?: number | null
          faturamento_promocao?: number | null
          id?: string
          margem?: number | null
          month?: number
          store_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "store_department_metrics_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_group_members: {
        Row: {
          group_store_id: string
          member_store_id: string
        }
        ComputedFields: never
        Insert: {
          group_store_id: string
          member_store_id: string
        }
        Update: {
          group_store_id?: string
          member_store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_group_members_group_store_id_fkey"
            columns: ["group_store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_group_members_member_store_id_fkey"
            columns: ["member_store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_metrics: {
        Row: {
          ajustes_manuais: NonNullable<Json>
          clientes: number | null
          created_at: string
          faturamento: number | null
          id: string
          margem: number | null
          meta_faturamento: number | null
          month: number
          store_id: string
          ticket_medio: number | null
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          ajustes_manuais?: NonNullable<Json>
          clientes?: number | null
          created_at?: string
          faturamento?: number | null
          id?: string
          margem?: number | null
          meta_faturamento?: number | null
          month: number
          store_id: string
          ticket_medio?: number | null
          updated_at?: string
          year: number
        }
        Update: {
          ajustes_manuais?: NonNullable<Json>
          clientes?: number | null
          created_at?: string
          faturamento?: number | null
          id?: string
          margem?: number | null
          meta_faturamento?: number | null
          month?: number
          store_id?: string
          ticket_medio?: number | null
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "store_metrics_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_product_metrics: {
        Row: {
          category: string
          created_at: string
          id: string
          month: number
          product_name: string
          store_id: string
          vendas_valor: number | null
          vendas_volume: number | null
          year: number
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          month: number
          product_name: string
          store_id: string
          vendas_valor?: number | null
          vendas_volume?: number | null
          year: number
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          month?: number
          product_name?: string
          store_id?: string
          vendas_valor?: number | null
          vendas_volume?: number | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "store_product_metrics_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_sync_jobs: {
        Row: {
          current_report: string | null
          d1: string
          failed: number
          finished_at: string | null
          id: string
          last_error: string | null
          lease_id: string | null
          lease_until: string | null
          processed: number
          started_at: string
          status: string
          store_id: string
          succeeded: number
          tasks: NonNullable<Json>
          total: number
          unavailable: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          current_report?: string | null
          d1: string
          failed?: number
          finished_at?: string | null
          id?: string
          last_error?: string | null
          lease_id?: string | null
          lease_until?: string | null
          processed?: number
          started_at?: string
          status?: string
          store_id: string
          succeeded?: number
          tasks?: NonNullable<Json>
          total?: number
          unavailable?: number
          updated_at?: string
        }
        Update: {
          current_report?: string | null
          d1?: string
          failed?: number
          finished_at?: string | null
          id?: string
          last_error?: string | null
          lease_id?: string | null
          lease_until?: string | null
          processed?: number
          started_at?: string
          status?: string
          store_id?: string
          succeeded?: number
          tasks?: NonNullable<Json>
          total?: number
          unavailable?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_sync_jobs_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_vr_config: {
        Row: {
          api_key: string
          api_url: string
          codigo_loja: string | null
          created_at: string
          enabled: boolean
          health_error: string | null
          id_usuario_vr: number | null
          last_check_at: string | null
          last_error: string | null
          last_sync_at: string | null
          latency_ms: number | null
          max_dias_consulta: number | null
          modo_sync: string
          online: boolean | null
          sistema: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          api_key: string
          api_url: string
          codigo_loja?: string | null
          created_at?: string
          enabled?: boolean
          health_error?: string | null
          id_usuario_vr?: number | null
          last_check_at?: string | null
          last_error?: string | null
          last_sync_at?: string | null
          latency_ms?: number | null
          max_dias_consulta?: number | null
          modo_sync?: string
          online?: boolean | null
          sistema?: string
          store_id: string
        }
        Update: {
          api_key?: string
          api_url?: string
          codigo_loja?: string | null
          created_at?: string
          enabled?: boolean
          health_error?: string | null
          id_usuario_vr?: number | null
          last_check_at?: string | null
          last_error?: string | null
          last_sync_at?: string | null
          latency_ms?: number | null
          max_dias_consulta?: number | null
          modo_sync?: string
          online?: boolean | null
          sistema?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_vr_config_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      stores: {
        Row: {
          area_m2: number
          colaboradores: number
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          area_m2?: number
          colaboradores?: number
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          area_m2?: number
          colaboradores?: number
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      temperatura_equipamentos: {
        Row: {
          ativo: boolean
          created_at: string
          department_id: string | null
          exige_foto: boolean
          id: string
          nome: string
          ordem: number
          store_id: string
          temp_max: number
          temp_min: number
          tipo: string
          turnos: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          department_id?: string | null
          exige_foto?: boolean
          id?: string
          nome: string
          ordem?: number
          store_id: string
          temp_max?: number
          temp_min?: number
          tipo?: string
          turnos?: string[]
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          department_id?: string | null
          exige_foto?: boolean
          id?: string
          nome?: string
          ordem?: number
          store_id?: string
          temp_max?: number
          temp_min?: number
          tipo?: string
          turnos?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "temperatura_equipamentos_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temperatura_equipamentos_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      temperatura_registros: {
        Row: {
          conforme: boolean
          created_at: string
          data: string
          equipamento_id: string
          id: string
          observacao: string | null
          photo_url: string | null
          store_id: string
          temperatura: number
          turno: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conforme?: boolean
          created_at?: string
          data?: string
          equipamento_id: string
          id?: string
          observacao?: string | null
          photo_url?: string | null
          store_id: string
          temperatura: number
          turno?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          conforme?: boolean
          created_at?: string
          data?: string
          equipamento_id?: string
          id?: string
          observacao?: string | null
          photo_url?: string | null
          store_id?: string
          temperatura?: number
          turno?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "temperatura_registros_equipamento_id_fkey"
            columns: ["equipamento_id"]
            isOneToOne: false
            referencedRelation: "temperatura_equipamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "temperatura_registros_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      titulo_planejamento: {
        Row: {
          categoria: string | null
          created_at: string
          data_prevista: string | null
          documento: string | null
          fornecedor: string | null
          id: string
          observacao: string | null
          prioridade: string
          responsavel: string | null
          situacao: string
          store_id: string
          titulo_ref: string
          updated_at: string
          updated_by: string | null
          valor: number | null
          vencimento: string | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          created_at?: string
          data_prevista?: string | null
          documento?: string | null
          fornecedor?: string | null
          id?: string
          observacao?: string | null
          prioridade?: string
          responsavel?: string | null
          situacao?: string
          store_id: string
          titulo_ref: string
          updated_at?: string
          updated_by?: string | null
          valor?: number | null
          vencimento?: string | null
        }
        Update: {
          categoria?: string | null
          created_at?: string
          data_prevista?: string | null
          documento?: string | null
          fornecedor?: string | null
          id?: string
          observacao?: string | null
          prioridade?: string
          responsavel?: string | null
          situacao?: string
          store_id?: string
          titulo_ref?: string
          updated_at?: string
          updated_by?: string | null
          valor?: number | null
          vencimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "titulo_planejamento_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_itens: {
        Row: {
          ativo: boolean
          config: NonNullable<Json>
          created_at: string
          duracao_seg: number
          id: string
          midia_path: string | null
          ordem: number
          tela_id: string
          tipo: string
          titulo: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          config?: NonNullable<Json>
          created_at?: string
          duracao_seg?: number
          id?: string
          midia_path?: string | null
          ordem?: number
          tela_id: string
          tipo?: string
          titulo?: string | null
        }
        Update: {
          ativo?: boolean
          config?: NonNullable<Json>
          created_at?: string
          duracao_seg?: number
          id?: string
          midia_path?: string | null
          ordem?: number
          tela_id?: string
          tipo?: string
          titulo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tv_itens_tela_id_fkey"
            columns: ["tela_id"]
            isOneToOne: false
            referencedRelation: "tv_telas"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_telas: {
        Row: {
          altura_m: number | null
          ativa: boolean
          colunas: number
          created_at: string
          id: string
          largura_m: number | null
          linhas: number
          nome: string
          resolucao_altura: number | null
          resolucao_largura: number | null
          store_id: string
        }
        ComputedFields: never
        Insert: {
          altura_m?: number | null
          ativa?: boolean
          colunas?: number
          created_at?: string
          id?: string
          largura_m?: number | null
          linhas?: number
          nome: string
          resolucao_altura?: number | null
          resolucao_largura?: number | null
          store_id: string
        }
        Update: {
          altura_m?: number | null
          ativa?: boolean
          colunas?: number
          created_at?: string
          id?: string
          largura_m?: number | null
          linhas?: number
          nome?: string
          resolucao_altura?: number | null
          resolucao_largura?: number | null
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tv_telas_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      user_department_access: {
        Row: {
          created_at: string
          department: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          department?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      user_module_access: {
        Row: {
          allowed: boolean
          created_at: string
          id: string
          module: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed?: boolean
          created_at?: string
          id?: string
          module: string
          user_id: string
        }
        Update: {
          allowed?: boolean
          created_at?: string
          id?: string
          module?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_store_access: {
        Row: {
          approved: boolean
          created_at: string
          id: string
          store_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          created_at?: string
          id?: string
          store_id: string
          user_id: string
        }
        Update: {
          approved?: boolean
          created_at?: string
          id?: string
          store_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_store_access_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      vendas_padaria: {
        Row: {
          ano: number | null
          created_at: string
          data: string
          dia_sem: string | null
          id: string
          loja: string | null
          lucro: number | null
          lucro_meta: number | null
          margem_meta: number | null
          margem_realizada: number | null
          mes: number | null
          mes_nome: string | null
          part_percent: number | null
          ranking_dia_semana: string | null
          tipo: string | null
          updated_at: string
          vendas_meta: number | null
          vendas_realizada: number | null
          volume: number | null
        }
        ComputedFields: never
        Insert: {
          ano?: number | null
          created_at?: string
          data: string
          dia_sem?: string | null
          id?: string
          loja?: string | null
          lucro?: number | null
          lucro_meta?: number | null
          margem_meta?: number | null
          margem_realizada?: number | null
          mes?: number | null
          mes_nome?: string | null
          part_percent?: number | null
          ranking_dia_semana?: string | null
          tipo?: string | null
          updated_at?: string
          vendas_meta?: number | null
          vendas_realizada?: number | null
          volume?: number | null
        }
        Update: {
          ano?: number | null
          created_at?: string
          data?: string
          dia_sem?: string | null
          id?: string
          loja?: string | null
          lucro?: number | null
          lucro_meta?: number | null
          margem_meta?: number | null
          margem_realizada?: number | null
          mes?: number | null
          mes_nome?: string | null
          part_percent?: number | null
          ranking_dia_semana?: string | null
          tipo?: string | null
          updated_at?: string
          vendas_meta?: number | null
          vendas_realizada?: number | null
          volume?: number | null
        }
        Relationships: []
      }
      vr_calendario: {
        Row: {
          data: string
          dia_sem: string
          editado: boolean
          id: string
          semana: number
          store_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          data: string
          dia_sem: string
          editado?: boolean
          id?: string
          semana: number
          store_id: string
          tipo: string
        }
        Update: {
          data?: string
          dia_sem?: string
          editado?: boolean
          id?: string
          semana?: number
          store_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "vr_calendario_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      vr_lancamento_map: {
        Row: {
          created_at: string
          descricao_vr: string | null
          id: string
          id_tipo: number
          store_id: string | null
          subtipo: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descricao_vr?: string | null
          id?: string
          id_tipo: number
          store_id?: string | null
          subtipo: string
          tipo: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          descricao_vr?: string | null
          id?: string
          id_tipo?: number
          store_id?: string | null
          subtipo?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vr_lancamento_map_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      vr_secao_departamento: {
        Row: {
          department: string
          id: string
          secao_vr: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          department: string
          id?: string
          secao_vr: string
          store_id: string
        }
        Update: {
          department?: string
          id?: string
          secao_vr?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vr_secao_departamento_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      websac_relatorios: {
        Row: {
          atualizado_em: string
          descricao: string | null
          nome: string
          sql: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          descricao?: string | null
          nome: string
          sql: string
        }
        Update: {
          atualizado_em?: string
          descricao?: string | null
          nome?: string
          sql?: string
        }
        Relationships: []
      }
      whatsapp_campanhas: {
        Row: {
          agendado_para: string | null
          contato_ids: string[]
          created_at: string
          created_by: string | null
          id: string
          imagens: string[]
          mensagem: string
          status: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          agendado_para?: string | null
          contato_ids?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          imagens?: string[]
          mensagem?: string
          status?: string
          titulo: string
        }
        Update: {
          agendado_para?: string | null
          contato_ids?: string[]
          created_at?: string
          created_by?: string | null
          id?: string
          imagens?: string[]
          mensagem?: string
          status?: string
          titulo?: string
        }
        Relationships: []
      }
      whatsapp_contatos: {
        Row: {
          ativo: boolean
          aviso_nota: boolean
          created_at: string
          grupo: string | null
          id: string
          nome: string
          relatorios: string[]
          status_itens: string[]
          store_id: string | null
          telefone: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          aviso_nota?: boolean
          created_at?: string
          grupo?: string | null
          id?: string
          nome: string
          relatorios?: string[]
          status_itens?: string[]
          store_id?: string | null
          telefone: string
        }
        Update: {
          ativo?: boolean
          aviso_nota?: boolean
          created_at?: string
          grupo?: string | null
          id?: string
          nome?: string
          relatorios?: string[]
          status_itens?: string[]
          store_id?: string | null
          telefone?: string
        }
        Relationships: []
      }
      whatsapp_envios: {
        Row: {
          campanha_id: string
          contato_id: string | null
          created_at: string
          enviado_em: string | null
          erro: string | null
          id: string
          imagens: string[]
          status: string
          telefone: string
        }
        ComputedFields: never
        Insert: {
          campanha_id: string
          contato_id?: string | null
          created_at?: string
          enviado_em?: string | null
          erro?: string | null
          id?: string
          imagens?: string[]
          status?: string
          telefone: string
        }
        Update: {
          campanha_id?: string
          contato_id?: string | null
          created_at?: string
          enviado_em?: string | null
          erro?: string | null
          id?: string
          imagens?: string[]
          status?: string
          telefone?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_envios_campanha_id_fkey"
            columns: ["campanha_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_campanhas"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_print_config: {
        Row: {
          aba: string | null
          altura_pagina: number
          corte_base: number
          corte_dir: number
          corte_esq: number
          corte_topo: number
          formato: string
          largura: number
          nome: string | null
          qualidade: number
          relatorio_id: string
          rota: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aba?: string | null
          altura_pagina?: number
          corte_base?: number
          corte_dir?: number
          corte_esq?: number
          corte_topo?: number
          formato?: string
          largura?: number
          nome?: string | null
          qualidade?: number
          relatorio_id: string
          rota?: string | null
          updated_at?: string
        }
        Update: {
          aba?: string | null
          altura_pagina?: number
          corte_base?: number
          corte_dir?: number
          corte_esq?: number
          corte_topo?: number
          formato?: string
          largura?: number
          nome?: string | null
          qualidade?: number
          relatorio_id?: string
          rota?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_produtos_diarios: {
        Row: {
          codigo: number
          created_at: string
          descricao: string | null
          id: string
          store_id: string
        }
        ComputedFields: never
        Insert: {
          codigo: number
          created_at?: string
          descricao?: string | null
          id?: string
          store_id: string
        }
        Update: {
          codigo?: number
          created_at?: string
          descricao?: string | null
          id?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_produtos_diarios_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_status_envios: {
        Row: {
          atualizado_em: string
          chave: string
          contato_id: string | null
          created_at: string
          dia: string | null
          erro: string | null
          id: string
          mensagem: string | null
          status: string
          store_id: string | null
          tentativas: number
          tipo: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          chave: string
          contato_id?: string | null
          created_at?: string
          dia?: string | null
          erro?: string | null
          id?: string
          mensagem?: string | null
          status?: string
          store_id?: string | null
          tentativas?: number
          tipo: string
        }
        Update: {
          atualizado_em?: string
          chave?: string
          contato_id?: string | null
          created_at?: string
          dia?: string | null
          erro?: string | null
          id?: string
          mensagem?: string | null
          status?: string
          store_id?: string | null
          tentativas?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_status_envios_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      encarte_historico_itens: {
        Row: {
          codigo: string | null
          data_fim: string | null
          data_inicio: string | null
          descricao: string | null
          ean: string | null
          encarte_id: string | null
          preco_clube: number | null
          preco_oferta: number | null
          status: string | null
          store_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "encarte_gerado_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      encarte_posicao_efetiva: {
        Row: {
          ativo: boolean | null
          categoria_id: string | null
          codigo: string | null
          created_at: string | null
          departamento: string | null
          descricao: string | null
          ean: string | null
          fixo: boolean | null
          id: string | null
          observacao: string | null
          peso: number | null
          posicao: string | null
          prioridade: number | null
          slot_preferido: number | null
          store_id: string | null
          tipo_alvo: string | null
          tipo_faixa: string | null
          updated_at: string | null
          vigencia_fim: string | null
          vigencia_inicio: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          categoria_id?: string | null
          codigo?: string | null
          created_at?: string | null
          departamento?: string | null
          descricao?: string | null
          ean?: string | null
          fixo?: boolean | null
          id?: string | null
          observacao?: string | null
          peso?: never
          posicao?: string | null
          prioridade?: number | null
          slot_preferido?: number | null
          store_id?: string | null
          tipo_alvo?: string | null
          tipo_faixa?: string | null
          updated_at?: string | null
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Update: {
          ativo?: boolean | null
          categoria_id?: string | null
          codigo?: string | null
          created_at?: string | null
          departamento?: string | null
          descricao?: string | null
          ean?: string | null
          fixo?: boolean | null
          id?: string | null
          observacao?: string | null
          peso?: never
          posicao?: string | null
          prioridade?: number | null
          slot_preferido?: number | null
          store_id?: string | null
          tipo_alvo?: string | null
          tipo_faixa?: string | null
          updated_at?: string | null
          vigencia_fim?: string | null
          vigencia_inicio?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "encarte_posicao_regra_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "encarte_categoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "encarte_posicao_regra_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      v_recebimento_painel: {
        Row: {
          bloqueadas: number | null
          cnpj_emitente: string | null
          codfornec: number | null
          com_divergencia_contagem: number | null
          com_ressalva: number | null
          entradas: number | null
          mes: string | null
          minutos_medios: number | null
          nome_emitente: string | null
          recebimentos: number | null
          store_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "recebimentos_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      vr_sync_status: {
        Row: {
          enabled: boolean | null
          health_error: string | null
          last_check_at: string | null
          last_sync_at: string | null
          latency_ms: number | null
          online: boolean | null
          store_id: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean | null
          health_error?: string | null
          last_check_at?: string | null
          last_sync_at?: string | null
          latency_ms?: number | null
          online?: boolean | null
          store_id?: string | null
        }
        Update: {
          enabled?: boolean | null
          health_error?: string | null
          last_check_at?: string | null
          last_sync_at?: string | null
          latency_ms?: number | null
          online?: boolean | null
          store_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_vr_config_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      admin_ajustar_dado_cliente: {
        Args: {
          p_campo: string
          p_confirmacao: string
          p_id: string
          p_indice: number
          p_liberar?: boolean
          p_store: string
          p_tipo: string
          p_token: string
          p_valor: number
        }
        Returns: undefined
      }
      admin_apagar_leituras_cliente: {
        Args: {
          p_confirmacao?: string
          p_fim: string
          p_inicio: string
          p_relatorio: string
          p_store: string
          p_token?: string
        }
        Returns: Json
      }
      admin_dados_edicao: {
        Args: {
          p_busca?: string
          p_fim: string
          p_inicio: string
          p_leitura?: number
          p_offset?: number
          p_relatorio?: string
          p_store: string
          p_tipo: string
        }
        Returns: Json
      }
      admin_dados_loja: { Args: { p_store: string }; Returns: Json }
      admin_store_sync_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          data_through: string
          last_saved_at: string
          saved_reports: number
          store_id: string
        }[]
      }
      cotacao_aprovar_pedido: {
        Args: {
          p_aprovado_nome: string
          p_cotacao_id: string
          p_dias_cobertura: number
          p_itens: Json
        }
        Returns: Json
      }
      cotacao_criar: {
        Args: {
          p_criado_por: string
          p_fornecedores: string[]
          p_itens: Json
          p_observacao: string
          p_prazo: string
          p_store_id: string
          p_titulo: string
        }
        Returns: string
      }
      cotacao_desfazer_aprovacao: {
        Args: { p_cotacao_id: string }
        Returns: Json
      }
      cotacao_fornecedor_abrir: {
        Args: { p_senha: string; p_token: string }
        Returns: Json
      }
      cotacao_fornecedor_conferir: {
        Args: { p_senha: string; p_token: string }
        Returns: Record<string, unknown>
      }
      cotacao_fornecedor_salvar: {
        Args: { p_precos: Json; p_senha: string; p_token: string }
        Returns: Json
      }
      cotacao_tem_acesso: { Args: { _cotacao_id: string }; Returns: boolean }
      distribuir_metas: {
        Args: {
          p_ano: number
          p_department: string
          p_faturamento: number
          p_margem_pct: number
          p_mes: number
          p_mix: number
          p_store_id: string
          p_volume: number
        }
        Returns: {
          dias_gerados: number
          total_meta: number
        }[]
      }
      encarte_pode_editar: { Args: { _store_id: string }; Returns: boolean }
      escala_pode_gerir: { Args: { p_store: string }; Returns: boolean }
      escala_salvar_geracao: {
        Args: {
          p_alertas: number
          p_alocacoes: Json
          p_ano: number
          p_erros: number
          p_mes: number
          p_store: string
        }
        Returns: string
      }
      escala_tem_acesso_loja: { Args: { p_store: string }; Returns: boolean }
      escala2_pode_gerir: { Args: { p_store: string }; Returns: boolean }
      escala2_salvar: {
        Args: {
          p_alertas: number
          p_ano: number
          p_dias: Json
          p_erros: number
          p_mes: number
          p_parecer?: string
          p_store: string
        }
        Returns: string
      }
      escala2_tem_acesso: { Args: { p_store: string }; Returns: boolean }
      fn_classificar_conta: {
        Args: { p_nome: string }
        Returns: {
          subtipo: string
          tipo: string
        }[]
      }
      fn_classificar_lancamento: {
        Args: {
          p_descricao: string
          p_observacao?: string
          p_tipo_entrada: string
        }
        Returns: {
          subtipo: string
          tipo: string
        }[]
      }
      fn_classificar_lancamentos: {
        Args: { p_limite?: number; p_store_id?: string }
        Returns: number
      }
      fn_classificar_pendentes: {
        Args: { p_limite?: number; p_store_id?: string }
        Returns: number
      }
      fn_classificar_tipo_extra: {
        Args: { p: string }
        Returns: {
          subtipo: string
          tipo: string
        }[]
      }
      fn_diagnostico_sistema: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      fn_grupo_recalc_all: { Args: { p_group: string }; Returns: undefined }
      fn_grupo_recalc_daily: {
        Args: { p_date: string; p_department: string; p_group: string }
        Returns: undefined
      }
      fn_grupo_recalc_dept_month: {
        Args: {
          p_department: string
          p_group: string
          p_month: number
          p_year: number
        }
        Returns: undefined
      }
      fn_grupo_recalc_store_month: {
        Args: { p_group: string; p_month: number; p_year: number }
        Returns: undefined
      }
      gerar_calendario: {
        Args: { p_fim: string; p_inicio: string; p_store_id: string }
        Returns: number
      }
      gerar_meta_mix: {
        Args: {
          p_ano: number
          p_bases: Json
          p_mes: number
          p_pct?: number
          p_store_id: string
        }
        Returns: {
          departamentos: number
          total_meta: number
        }[]
      }
      gerar_metas: {
        Args: {
          p_ano: number
          p_base?: string
          p_department: string
          p_mes: number
          p_store_id: string
        }
        Returns: {
          dias_gerados: number
          total_meta: number
        }[]
      }
      gerar_metas_compra: {
        Args: { p_ano: number; p_mes: number; p_store_id: string }
        Returns: {
          departamentos: number
          meta_compra_total: number
          meta_venda_total: number
        }[]
      }
      get_sync_rede_cron_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      importar_lancamentos_vr: {
        Args: {
          p_fim: string
          p_inicio: string
          p_store_id: string
          p_user_id?: string
        }
        Returns: {
          gravados: number
          linhas: number
        }[]
      }
      importar_lancamentos_vr_auto: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      is_demo_account: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_supervisor: { Args: { _user_id?: string }; Returns: boolean }
      jornada_criar_tarefa_pessoal: {
        Args: {
          p_cadencia: Database["public"]["Enums"]["jornada_cadencia"]
          p_checklist: string[]
          p_descricao: string
          p_perfil: string
          p_periodo: string
          p_store: string
          p_titulo: string
        }
        Returns: string
      }
      jornada_definir_rota_pessoal: {
        Args: { p_rota: string; p_template: string }
        Returns: undefined
      }
      jornada_editar_tarefa_pessoal:
        | {
            Args: {
              p_descricao: string
              p_rota: string
              p_template: string
              p_titulo: string
            }
            Returns: undefined
          }
        | {
            Args: {
              p_cadencia: string
              p_descricao: string
              p_periodo: string
              p_rota: string
              p_template: string
              p_titulo: string
            }
            Returns: undefined
          }
        | {
            Args: {
              p_cadencia: string
              p_descricao: string
              p_perfil: string
              p_periodo: string
              p_rota: string
              p_template: string
              p_titulo: string
            }
            Returns: undefined
          }
      jornada_nomes_usuarios: {
        Args: { p_ids: string[]; p_store: string }
        Returns: {
          nome: string
          user_id: string
        }[]
      }
      jornada_ressincronizar_checklist: {
        Args: { p_template_id: string }
        Returns: number
      }
      jornada_tem_acesso_loja: { Args: { p_store: string }; Returns: boolean }
      loja_max_dias_consulta: { Args: { p_store: string }; Returns: number }
      meta_dia_sazonal: { Args: { p_data: string }; Returns: boolean }
      meta_venda_mes_dashboard: {
        Args: { p_ano: number; p_mes: number; p_store_id: string }
        Returns: number
      }
      minutos_para_cron: { Args: { minutos: number }; Returns: string }
      mix_atualizar_base: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      mix_base_resumo: {
        Args: Record<PropertyKey, never>
        Returns: {
          atualizado_em: string
          dias: number
          eans: number
          loja: string
          store_id: string
          vendas: number
        }[]
      }
      mix_ean: { Args: { v: string }; Returns: string }
      mix_pode_ver: { Args: { _store_id: string }; Returns: boolean }
      mix_sugestoes: {
        Args: { p_presenca_min?: number; p_store_id: string; p_top?: number }
        Returns: {
          categoria: string
          descricao: string
          ean: string
          grupo: string
          lojas_base: number
          lojas_curva_a: number
          lojas_curva_ab: number
          lojas_vendem: number
          margem_pct: number
          part_secao_pct: number
          preco_medio: number
          presenca_pct: number
          prioridade: number
          situacao: string
          unid_mes_loja: number
          venda_mes_loja: number
        }[]
      }
      ncm_ref_ean: { Args: { p: string }; Returns: string }
      ncm_ref_ncm: { Args: { p: Json }; Returns: string }
      ncm_referencia_atualizar: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      ncm_referencia_consultar: { Args: { p_store_id: string }; Returns: Json }
      ncm_referencia_recalcular: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      pode_gerenciar_loja: { Args: { _store_id: string }; Returns: boolean }
      redistribuir_metas: {
        Args: {
          p_ano: number
          p_department: string
          p_mes: number
          p_store_id: string
        }
        Returns: {
          dias_ativos: number
          total_meta: number
        }[]
      }
      semear_taxas_padrao: {
        Args: {
          p_department: string
          p_store_id: string
          p_tx_base?: number
          p_tx_forte?: number
          p_tx_margem?: number
        }
        Returns: number
      }
      store_sistema: { Args: { _store_id: string }; Returns: string }
      sync_diario_d1_auto: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      sync_rede_mensal_auto: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      tem_acesso_loja: { Args: { _store_id: string }; Returns: boolean }
      tv_pode_gerir: { Args: { _store_id: string }; Returns: boolean }
      usuario_ativo: { Args: Record<PropertyKey, never>; Returns: boolean }
      whatsapp_pode_gerir: { Args: { _store_id: string }; Returns: boolean }
      whatsapp_tem_modulo: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user" | "supervisor"
      escala_regime: "5x2" | "compensatorio_cct"
      escala_status_dia:
        | "TRABALHO"
        | "FOLGA"
        | "FOLGA_COMP"
        | "FERIAS"
        | "ATESTADO"
        | "AFASTADO"
        | "FERIADO"
        | "LOJA_FECHADA"
      escala_status_periodo: "rascunho" | "publicada"
      escala_tipo_data: "feriado" | "pico"
      jornada_cadencia: "diaria" | "semanal" | "mensal" | "quinzenal"
      jornada_status: "a_fazer" | "em_andamento" | "concluida"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user", "supervisor"],
      escala_regime: ["5x2", "compensatorio_cct"],
      escala_status_dia: [
        "TRABALHO",
        "FOLGA",
        "FOLGA_COMP",
        "FERIAS",
        "ATESTADO",
        "AFASTADO",
        "FERIADO",
        "LOJA_FECHADA",
      ],
      escala_status_periodo: ["rascunho", "publicada"],
      escala_tipo_data: ["feriado", "pico"],
      jornada_cadencia: ["diaria", "semanal", "mensal", "quinzenal"],
      jornada_status: ["a_fazer", "em_andamento", "concluida"],
    },
  },
} as const
