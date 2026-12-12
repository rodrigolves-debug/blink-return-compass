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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      label_codes: {
        Row: {
          archived_at: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          code: string
          created_at: string
          created_by: string
          created_by_email: string | null
          id: string
          label_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          code: string
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          label_id: string
        }
        Update: {
          archived_at?: string | null
          carrier?: Database["public"]["Enums"]["carrier"]
          code?: string
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          label_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "label_codes_label_id_fkey"
            columns: ["label_id"]
            isOneToOne: false
            referencedRelation: "labels"
            referencedColumns: ["id"]
          },
        ]
      }
      label_folders: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string
          created_by_email: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          name: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      labels: {
        Row: {
          archived_at: string | null
          color: string
          created_at: string
          created_by: string
          created_by_email: string | null
          folder_id: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          color?: string
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          folder_id: string
          id?: string
          name: string
        }
        Update: {
          archived_at?: string | null
          color?: string
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          folder_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "labels_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "label_folders"
            referencedColumns: ["id"]
          },
        ]
      }
      package_events: {
        Row: {
          action: string
          actor: string | null
          actor_email: string | null
          created_at: string
          id: number
          package_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          actor_email?: string | null
          created_at?: string
          id?: number
          package_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          action?: string
          actor?: string | null
          actor_email?: string | null
          created_at?: string
          id?: number
          package_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      packages: {
        Row: {
          archived_at: string | null
          batch_id: string | null
          caf: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          category: Database["public"]["Enums"]["pkg_category"]
          code: string
          confirmed_import_id: string | null
          created_at: string
          created_by: string
          created_by_email: string | null
          district: string | null
          id: string
          in_trip: boolean | null
          notes: string | null
          received_at: string | null
          received_by_email: string | null
          returned_at: string | null
          returned_by_email: string | null
          sent_at: string | null
          sent_by_email: string | null
          shipment_id: string | null
          stage: Database["public"]["Enums"]["pkg_stage"]
          status: Database["public"]["Enums"]["pkg_status"]
          updated_at: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          batch_id?: string | null
          caf?: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          category: Database["public"]["Enums"]["pkg_category"]
          code: string
          confirmed_import_id?: string | null
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          district?: string | null
          id?: string
          in_trip?: boolean | null
          notes?: string | null
          received_at?: string | null
          received_by_email?: string | null
          returned_at?: string | null
          returned_by_email?: string | null
          sent_at?: string | null
          sent_by_email?: string | null
          shipment_id?: string | null
          stage?: Database["public"]["Enums"]["pkg_stage"]
          status?: Database["public"]["Enums"]["pkg_status"]
          updated_at?: string
          weight_kg?: number | null
        }
        Update: {
          archived_at?: string | null
          batch_id?: string | null
          caf?: string | null
          carrier?: Database["public"]["Enums"]["carrier"]
          category?: Database["public"]["Enums"]["pkg_category"]
          code?: string
          confirmed_import_id?: string | null
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          district?: string | null
          id?: string
          in_trip?: boolean | null
          notes?: string | null
          received_at?: string | null
          received_by_email?: string | null
          returned_at?: string | null
          returned_by_email?: string | null
          sent_at?: string | null
          sent_by_email?: string | null
          shipment_id?: string | null
          stage?: Database["public"]["Enums"]["pkg_stage"]
          status?: Database["public"]["Enums"]["pkg_status"]
          updated_at?: string
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "packages_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "return_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packages_confirmed_import_id_fkey"
            columns: ["confirmed_import_id"]
            isOneToOne: false
            referencedRelation: "sheet_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "packages_shipment_id_fkey"
            columns: ["shipment_id"]
            isOneToOne: false
            referencedRelation: "return_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      pnr_events: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          id: number
          pnr_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          id?: number
          pnr_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          id?: number
          pnr_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      pnr_items: {
        Row: {
          archived_at: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          code: string
          created_at: string
          created_by: string
          created_by_email: string | null
          id: string
          notes: string | null
          source_import_id: string | null
          source_row: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          code: string
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          notes?: string | null
          source_import_id?: string | null
          source_row?: number | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          carrier?: Database["public"]["Enums"]["carrier"]
          code?: string
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          notes?: string | null
          source_import_id?: string | null
          source_row?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pnr_items_source_import_id_fkey"
            columns: ["source_import_id"]
            isOneToOne: false
            referencedRelation: "sheet_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      receiving_caf_matches: {
        Row: {
          code: string
          id: string
          scan_id: string
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          id?: string
          scan_id: string
          trip_id: string
        }
        Update: {
          code?: string
          id?: string
          scan_id?: string
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "receiving_caf_matches_scan_id_fkey"
            columns: ["scan_id"]
            isOneToOne: true
            referencedRelation: "receiving_scans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receiving_caf_matches_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: false
            referencedRelation: "receiving_caf_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      receiving_caf_trips: {
        Row: {
          created_at: string
          created_by: string
          finalized_at: string | null
          finalized_by: string | null
          id: string
          manifest: NonNullable<Json>
          name: string
          originals: NonNullable<Json>
          sources: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          manifest: NonNullable<Json>
          name: string
          originals: NonNullable<Json>
          sources: NonNullable<Json>
        }
        Update: {
          created_at?: string
          created_by?: string
          finalized_at?: string | null
          finalized_by?: string | null
          id?: string
          manifest?: NonNullable<Json>
          name?: string
          originals?: NonNullable<Json>
          sources?: NonNullable<Json>
        }
        Relationships: []
      }
      receiving_scans: {
        Row: {
          archive_reason: string | null
          archived_at: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          city: string
          code: string
          id: string
          in_trip: boolean | null
          scanned_at: string
          scanned_by: string
          scanned_by_email: string
          scanner_id: string
        }
        ComputedFields: never
        Insert: {
          archive_reason?: string | null
          archived_at?: string | null
          carrier: Database["public"]["Enums"]["carrier"]
          city: string
          code: string
          id?: string
          in_trip?: boolean | null
          scanned_at?: string
          scanned_by?: string
          scanned_by_email?: string
          scanner_id: string
        }
        Update: {
          archive_reason?: string | null
          archived_at?: string | null
          carrier?: Database["public"]["Enums"]["carrier"]
          city?: string
          code?: string
          id?: string
          in_trip?: boolean | null
          scanned_at?: string
          scanned_by?: string
          scanned_by_email?: string
          scanner_id?: string
        }
        Relationships: []
      }
      return_batches: {
        Row: {
          carrier: Database["public"]["Enums"]["carrier"]
          created_at: string
          created_by: string
          created_by_email: string | null
          id: string
          kind: string
          label: string
          notes: string | null
          package_count: number
          reference: string | null
        }
        ComputedFields: never
        Insert: {
          carrier: Database["public"]["Enums"]["carrier"]
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          kind?: string
          label: string
          notes?: string | null
          package_count?: number
          reference?: string | null
        }
        Update: {
          carrier?: Database["public"]["Enums"]["carrier"]
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          id?: string
          kind?: string
          label?: string
          notes?: string | null
          package_count?: number
          reference?: string | null
        }
        Relationships: []
      }
      sheet_import_rows: {
        Row: {
          carrier: string | null
          code: string | null
          detail: string | null
          id: number
          import_id: string
          journey_type: string | null
          package_id: string | null
          raw: NonNullable<Json>
          result: string
          row_number: number
        }
        ComputedFields: never
        Insert: {
          carrier?: string | null
          code?: string | null
          detail?: string | null
          id?: number
          import_id: string
          journey_type?: string | null
          package_id?: string | null
          raw?: NonNullable<Json>
          result: string
          row_number: number
        }
        Update: {
          carrier?: string | null
          code?: string | null
          detail?: string | null
          id?: number
          import_id?: string
          journey_type?: string | null
          package_id?: string | null
          raw?: NonNullable<Json>
          result?: string
          row_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "sheet_import_rows_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "sheet_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      sheet_imports: {
        Row: {
          carrier: Database["public"]["Enums"]["carrier"] | null
          confirmed_at: string | null
          created_at: string
          created_by: string
          created_by_email: string | null
          file_hash: string | null
          file_name: string
          id: string
          kind: string
          original_base64: string | null
          summary: NonNullable<Json>
          total_rows: number
        }
        ComputedFields: never
        Insert: {
          carrier?: Database["public"]["Enums"]["carrier"] | null
          confirmed_at?: string | null
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          file_hash?: string | null
          file_name: string
          id?: string
          kind?: string
          original_base64?: string | null
          summary?: NonNullable<Json>
          total_rows?: number
        }
        Update: {
          carrier?: Database["public"]["Enums"]["carrier"] | null
          confirmed_at?: string | null
          created_at?: string
          created_by?: string
          created_by_email?: string | null
          file_hash?: string | null
          file_name?: string
          id?: string
          kind?: string
          original_base64?: string | null
          summary?: NonNullable<Json>
          total_rows?: number
        }
        Relationships: []
      }
      team_access_codes: {
        Row: {
          code_hash: string
          created_at: string
          id: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          id?: string
          revoked_at?: string | null
        }
        Update: {
          code_hash?: string
          created_at?: string
          id?: string
          revoked_at?: string | null
        }
        Relationships: []
      }
      team_members: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      caf_awb_details: { Args: { p_codes: string[] }; Returns: Json }
      can_correct_unconfirmed_soc: {
        Args: { new_row: Json; old_row: Json }
        Returns: boolean
      }
      confirm_sheet_import: {
        Args: {
          p_carrier: Database["public"]["Enums"]["carrier"]
          p_file: string
          p_id: string
          p_kind: string
          p_lines: Json
          p_name: string
        }
        Returns: Json
      }
      create_receiving_caf_trip: {
        Args: {
          p_id: string
          p_manifest: Json
          p_name: string
          p_originals: Json
          p_sources: Json
        }
        Returns: string
      }
      finalize_receiving_caf: { Args: { p_trip: string }; Returns: string }
      is_team_member: { Args: { _uid: string }; Returns: boolean }
      join_team: { Args: { p_code?: string }; Returns: boolean }
      return_to_carrier: {
        Args: {
          p_carrier: Database["public"]["Enums"]["carrier"]
          p_ids: string[]
          p_notes: string
          p_reference: string
        }
        Returns: Json
      }
      scan_receiving_caf: {
        Args: {
          p_city: string
          p_code: string
          p_scanner: string
          p_trip: string
        }
        Returns: Json
      }
    }
    Enums: {
      carrier: "shopee" | "imile" | "total_express"
      pkg_category: "avaria" | "duplicado" | "pudo" | "devolucao"
      pkg_stage:
        | "na_base"
        | "enviado_soc"
        | "conferencia_legado"
        | "devolvido_transportadora"
      pkg_status: "pendente" | "devolvido"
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
      carrier: ["shopee", "imile", "total_express"],
      pkg_category: ["avaria", "duplicado", "pudo", "devolucao"],
      pkg_stage: [
        "na_base",
        "enviado_soc",
        "conferencia_legado",
        "devolvido_transportadora",
      ],
      pkg_status: ["pendente", "devolvido"],
    },
  },
} as const
