
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "availability": {
                  Row: {
                    "minutes": number,"user_id": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "minutes": number,"user_id"?: string,"weekday": number
                  }
                  Update: {
                    "minutes"?: number,"user_id"?: string,"weekday"?: number
                  }
                  Relationships: [
                    
                  ]
                },"busy_blocks": {
                  Row: {
                    "calendar_id": string,"date": string,"minutes": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_id": string,"date": string,"minutes": number,"user_id"?: string
                  }
                  Update: {
                    "calendar_id"?: string,"date"?: string,"minutes"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "busy_blocks_calendar_id_user_id_fkey"
      columns: ["calendar_id","user_id"]
isOneToOne: false
      referencedRelation: "calendars"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"calendars": {
                  Row: {
                    "created_at": string,"enabled": boolean,"id": string,"name": string,"provider": string | null,"synced_at": string | null,"url": string | null,"url_sealed": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enabled"?: boolean,"id"?: string,"name": string,"provider"?: string | null,"synced_at"?: string | null,"url"?: string | null,"url_sealed"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"enabled"?: boolean,"id"?: string,"name"?: string,"provider"?: string | null,"synced_at"?: string | null,"url"?: string | null,"url_sealed"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"commits": {
                  Row: {
                    "at": string,"hash": string,"id": string,"item_id": string | null,"message": string,"parent_hash": string | null,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"hash": string,"id"?: string,"item_id"?: string | null,"message": string,"parent_hash"?: string | null,"user_id"?: string,"workspace_id"?: string
                  }
                  Update: {
                    "at"?: string,"hash"?: string,"id"?: string,"item_id"?: string | null,"message"?: string,"parent_hash"?: string | null,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "commits_item_id_workspace_id_fkey"
      columns: ["item_id","workspace_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "commits_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"day_overrides": {
                  Row: {
                    "date": string,"minutes": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date": string,"minutes": number,"user_id"?: string
                  }
                  Update: {
                    "date"?: string,"minutes"?: number,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"deps": {
                  Row: {
                    "created_at": string,"id": string,"item_id": string | null,"on_item": string | null,"on_project": string | null,"project_id": string | null,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"item_id"?: string | null,"on_item"?: string | null,"on_project"?: string | null,"project_id"?: string | null,"user_id"?: string,"workspace_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"item_id"?: string | null,"on_item"?: string | null,"on_project"?: string | null,"project_id"?: string | null,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deps_item_id_workspace_id_fkey"
      columns: ["item_id","workspace_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "deps_on_item_workspace_id_fkey"
      columns: ["on_item","workspace_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "deps_on_project_workspace_id_fkey"
      columns: ["on_project","workspace_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "deps_project_id_workspace_id_fkey"
      columns: ["project_id","workspace_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "deps_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "created_at": string,"id": string,"label": string,"last_seen_at": string,"revoked_at": string | null,"session_id": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"label": string,"last_seen_at"?: string,"revoked_at"?: string | null,"session_id"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"label"?: string,"last_seen_at"?: string,"revoked_at"?: string | null,"session_id"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"item_labels": {
                  Row: {
                    "cascade": boolean,"item_id": string,"label_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cascade"?: boolean,"item_id": string,"label_id": string,"workspace_id"?: string
                  }
                  Update: {
                    "cascade"?: boolean,"item_id"?: string,"label_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_labels_item_id_workspace_id_fkey"
      columns: ["item_id","workspace_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "item_labels_label_id_workspace_id_fkey"
      columns: ["label_id","workspace_id"]
isOneToOne: false
      referencedRelation: "labels"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "item_labels_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"items": {
                  Row: {
                    "archived": boolean,"created_at": string,"difficulty": number,"done_at": string | null,"due_at": string | null,"est_minutes": number,"id": string,"notes": string | null,"parent_id": string | null,"priority": number,"project_id": string | null,"status": Database["public"]['Enums']["ticket_status"],"title": string,"unblocked": boolean,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived"?: boolean,"created_at"?: string,"difficulty": number,"done_at"?: string | null,"due_at"?: string | null,"est_minutes": number,"id"?: string,"notes"?: string | null,"parent_id"?: string | null,"priority"?: number,"project_id"?: string | null,"status"?: Database["public"]['Enums']["ticket_status"],"title": string,"unblocked"?: boolean,"user_id"?: string,"workspace_id"?: string
                  }
                  Update: {
                    "archived"?: boolean,"created_at"?: string,"difficulty"?: number,"done_at"?: string | null,"due_at"?: string | null,"est_minutes"?: number,"id"?: string,"notes"?: string | null,"parent_id"?: string | null,"priority"?: number,"project_id"?: string | null,"status"?: Database["public"]['Enums']["ticket_status"],"title"?: string,"unblocked"?: boolean,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "items_parent_id_workspace_id_fkey"
      columns: ["parent_id","workspace_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "items_project_id_workspace_id_fkey"
      columns: ["project_id","workspace_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "items_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"labels": {
                  Row: {
                    "color": string,"created_at": string,"id": string,"key": string | null,"name": string | null,"note": string | null,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"id"?: string,"key"?: string | null,"name"?: string | null,"note"?: string | null,"workspace_id"?: string
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"id"?: string,"key"?: string | null,"name"?: string | null,"note"?: string | null,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "labels_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"layouts": {
                  Row: {
                    "desktop": Json | null,"phone": Json | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "desktop"?: Json | null,"phone"?: Json | null,"user_id"?: string
                  }
                  Update: {
                    "desktop"?: Json | null,"phone"?: Json | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"logs": {
                  Row: {
                    "created_at": string,"date": string,"id": string,"item_id": string,"minutes": number,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"date": string,"id"?: string,"item_id": string,"minutes": number,"user_id"?: string,"workspace_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"date"?: string,"id"?: string,"item_id"?: string,"minutes"?: number,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "logs_item_id_workspace_id_fkey"
      columns: ["item_id","workspace_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "logs_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"mcp_grants": {
                  Row: {
                    "client_id": string,"client_name": string | null,"created_at": string,"sealed_key": string | null,"timezone": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"client_name"?: string | null,"created_at"?: string,"sealed_key"?: string | null,"timezone"?: string,"user_id"?: string
                  }
                  Update: {
                    "client_id"?: string,"client_name"?: string | null,"created_at"?: string,"sealed_key"?: string | null,"timezone"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"pins": {
                  Row: {
                    "created_at": string,"date": string,"item_id": string,"minutes": number,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"date": string,"item_id": string,"minutes": number,"user_id"?: string,"workspace_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"date"?: string,"item_id"?: string,"minutes"?: number,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pins_item_id_workspace_id_fkey"
      columns: ["item_id","workspace_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "pins_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"project_labels": {
                  Row: {
                    "cascade": boolean,"label_id": string,"project_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cascade"?: boolean,"label_id": string,"project_id": string,"workspace_id"?: string
                  }
                  Update: {
                    "cascade"?: boolean,"label_id"?: string,"project_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "project_labels_label_id_workspace_id_fkey"
      columns: ["label_id","workspace_id"]
isOneToOne: false
      referencedRelation: "labels"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "project_labels_project_id_workspace_id_fkey"
      columns: ["project_id","workspace_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "project_labels_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"projects": {
                  Row: {
                    "archived": boolean,"code": string,"color": string,"created_at": string,"former_codes": string[],"id": string,"name": string,"note": string | null,"parent_id": string | null,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived"?: boolean,"code": string,"color"?: string,"created_at"?: string,"former_codes"?: string[],"id"?: string,"name": string,"note"?: string | null,"parent_id"?: string | null,"user_id"?: string,"workspace_id"?: string
                  }
                  Update: {
                    "archived"?: boolean,"code"?: string,"color"?: string,"created_at"?: string,"former_codes"?: string[],"id"?: string,"name"?: string,"note"?: string | null,"parent_id"?: string | null,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "projects_parent_id_workspace_id_fkey"
      columns: ["parent_id","workspace_id"]
isOneToOne: false
      referencedRelation: "projects"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "projects_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"skips": {
                  Row: {
                    "date": string,"item_id": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "date": string,"item_id": string,"user_id"?: string,"workspace_id"?: string
                  }
                  Update: {
                    "date"?: string,"item_id"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "skips_item_id_workspace_id_fkey"
      columns: ["item_id","workspace_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","workspace_id"]
    },{
      foreignKeyName: "skips_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"study": {
                  Row: {
                    "count_up": boolean,"elapsed_ms": number,"extra_ms": number,"focus_min": number,"item_id": string | null,"long_every": number,"long_min": number,"phase": string,"round": number,"run_id": string,"short_min": number,"sound": string,"started_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count_up"?: boolean,"elapsed_ms"?: number,"extra_ms"?: number,"focus_min"?: number,"item_id"?: string | null,"long_every"?: number,"long_min"?: number,"phase"?: string,"round"?: number,"run_id"?: string,"short_min"?: number,"sound"?: string,"started_at"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "count_up"?: boolean,"elapsed_ms"?: number,"extra_ms"?: number,"focus_min"?: number,"item_id"?: string | null,"long_every"?: number,"long_min"?: number,"phase"?: string,"round"?: number,"run_id"?: string,"short_min"?: number,"sound"?: string,"started_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_item_id_user_id_fkey"
      columns: ["item_id","user_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"vault": {
                  Row: {
                    "asked_at": string,"kdf": string | null,"kdf_params": Json | null,"kdf_salt": string | null,"user_id": string,"wrapped_by_passphrase": string | null,"wrapped_by_recovery": string | null,"wrapped_previous": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "asked_at"?: string,"kdf"?: string | null,"kdf_params"?: Json | null,"kdf_salt"?: string | null,"user_id"?: string,"wrapped_by_passphrase"?: string | null,"wrapped_by_recovery"?: string | null,"wrapped_previous"?: string | null
                  }
                  Update: {
                    "asked_at"?: string,"kdf"?: string | null,"kdf_params"?: Json | null,"kdf_salt"?: string | null,"user_id"?: string,"wrapped_by_passphrase"?: string | null,"wrapped_by_recovery"?: string | null,"wrapped_previous"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"vault_passkeys": {
                  Row: {
                    "created_at": string,"credential_id": string,"label": string,"user_id": string,"wrapped_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"credential_id": string,"label": string,"user_id"?: string,"wrapped_key": string
                  }
                  Update: {
                    "created_at"?: string,"credential_id"?: string,"label"?: string,"user_id"?: string,"wrapped_key"?: string
                  }
                  Relationships: [
                    
                  ]
                },"workspace_members": {
                  Row: {
                    "created_at": string,"role": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role"?: string,"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_members_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspaces": {
                  Row: {
                    "archived": boolean,"created_at": string,"id": string,"name": string,"owner_id": string,"personal": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "archived"?: boolean,"created_at"?: string,"id"?: string,"name"?: string,"owner_id": string,"personal"?: boolean
                  }
                  Update: {
                    "archived"?: boolean,"created_at"?: string,"id"?: string,"name"?: string,"owner_id"?: string,"personal"?: boolean
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "agent_ok":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"my_workspaces":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"personal_workspace":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"ping":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"revoke_device":
{ Args: { "device": string }; Returns: undefined
                           },
"set_workspace_archived":
{ Args: { "value": boolean,"ws": string }; Returns: undefined
                           }
          }
          Enums: {
            "ticket_status": "todo"|"doing"|"review"|"done"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "ticket_status": ["todo", "doing", "review", "done"]
          }
        }
} as const
