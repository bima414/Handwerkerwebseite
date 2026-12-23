
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activity_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_type": string,"business_id": string | null,"created_at": string,"entity_id": string | null,"entity_type": string | null,"id": number,"metadata": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_type"?: string,"business_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: never,"metadata"?: NonNullable<Json>
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_type"?: string,"business_id"?: string | null,"created_at"?: string,"entity_id"?: string | null,"entity_type"?: string | null,"id"?: never,"metadata"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_logs_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_usage": {
                  Row: {
                    "business_id": string,"conversation_id": string | null,"created_at": string,"id": number,"input_tokens": number,"model": string,"outcome": string,"output_tokens": number,"provider": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"conversation_id"?: string | null,"created_at"?: string,"id"?: never,"input_tokens"?: number,"model": string,"outcome"?: string,"output_tokens"?: number,"provider": string
                  }
                  Update: {
                    "business_id"?: string,"conversation_id"?: string | null,"created_at"?: string,"id"?: never,"input_tokens"?: number,"model"?: string,"outcome"?: string,"output_tokens"?: number,"provider"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_usage_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "block_end": string,"block_start": string,"buffer_minutes": number,"business_id": string,"created_at": string,"created_by": string | null,"customer_id": string | null,"ends_at": string,"external_calendar": string | null,"external_event_id": string | null,"id": string,"lead_id": string | null,"location": string | null,"notes": string,"service_id": string | null,"source": string,"starts_at": string,"status": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "block_end"?: string,"block_start"?: string,"buffer_minutes"?: number,"business_id": string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"ends_at": string,"external_calendar"?: string | null,"external_event_id"?: string | null,"id"?: string,"lead_id"?: string | null,"location"?: string | null,"notes"?: string,"service_id"?: string | null,"source"?: string,"starts_at": string,"status"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "block_end"?: string,"block_start"?: string,"buffer_minutes"?: number,"business_id"?: string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"ends_at"?: string,"external_calendar"?: string | null,"external_event_id"?: string | null,"id"?: string,"lead_id"?: string | null,"location"?: string | null,"notes"?: string,"service_id"?: string | null,"source"?: string,"starts_at"?: string,"status"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_business_id_customer_id_fkey"
      columns: ["business_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "appointments_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_business_id_lead_id_fkey"
      columns: ["business_id","lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "appointments_business_id_service_id_fkey"
      columns: ["business_id","service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "appointments_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"business_members": {
                  Row: {
                    "business_id": string,"created_at": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_members_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "business_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"business_settings": {
                  Row: {
                    "appointment_auto_confirm": boolean,"assistant_name": string,"auto_feedback_request": boolean,"booking_horizon_days": number,"buffer_minutes": number,"business_id": string,"data_retention_days": number,"default_appointment_minutes": number,"display_phone": string | null,"email_notifications": boolean,"emergency_info": string,"escalation_rules": string,"excluded_services": string,"google_review_url": string | null,"greeting": string,"holiday_state": string,"lead_confirmation_email": boolean,"min_notice_hours": number,"opening_hours": NonNullable<Json>,"privacy_policy_url": string | null,"service_area": string,"timezone": string,"updated_at": string,"widget_allowed_origins": (string)[],"widget_enabled": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_auto_confirm"?: boolean,"assistant_name"?: string,"auto_feedback_request"?: boolean,"booking_horizon_days"?: number,"buffer_minutes"?: number,"business_id": string,"data_retention_days"?: number,"default_appointment_minutes"?: number,"display_phone"?: string | null,"email_notifications"?: boolean,"emergency_info"?: string,"escalation_rules"?: string,"excluded_services"?: string,"google_review_url"?: string | null,"greeting"?: string,"holiday_state"?: string,"lead_confirmation_email"?: boolean,"min_notice_hours"?: number,"opening_hours"?: NonNullable<Json>,"privacy_policy_url"?: string | null,"service_area"?: string,"timezone"?: string,"updated_at"?: string,"widget_allowed_origins"?: (string)[],"widget_enabled"?: boolean
                  }
                  Update: {
                    "appointment_auto_confirm"?: boolean,"assistant_name"?: string,"auto_feedback_request"?: boolean,"booking_horizon_days"?: number,"buffer_minutes"?: number,"business_id"?: string,"data_retention_days"?: number,"default_appointment_minutes"?: number,"display_phone"?: string | null,"email_notifications"?: boolean,"emergency_info"?: string,"escalation_rules"?: string,"excluded_services"?: string,"google_review_url"?: string | null,"greeting"?: string,"holiday_state"?: string,"lead_confirmation_email"?: boolean,"min_notice_hours"?: number,"opening_hours"?: NonNullable<Json>,"privacy_policy_url"?: string | null,"service_area"?: string,"timezone"?: string,"updated_at"?: string,"widget_allowed_origins"?: (string)[],"widget_enabled"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "business_settings_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"businesses": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"brand_color": string,"city": string | null,"contact_name": string,"created_at": string,"demo_mode": boolean,"email": string | null,"id": string,"industry": string,"is_demo": boolean,"logo_url": string | null,"name": string,"onboarding_completed_at": string | null,"phone": string | null,"postal_code": string | null,"public_id": string,"status": string,"street": string | null,"suspended_reason": string | null,"updated_at": string,"website": string | null,"website_domain": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"brand_color"?: string,"city"?: string | null,"contact_name"?: string,"created_at"?: string,"demo_mode"?: boolean,"email"?: string | null,"id"?: string,"industry"?: string,"is_demo"?: boolean,"logo_url"?: string | null,"name": string,"onboarding_completed_at"?: string | null,"phone"?: string | null,"postal_code"?: string | null,"public_id"?: string,"status"?: string,"street"?: string | null,"suspended_reason"?: string | null,"updated_at"?: string,"website"?: string | null,"website_domain"?: never
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"brand_color"?: string,"city"?: string | null,"contact_name"?: string,"created_at"?: string,"demo_mode"?: boolean,"email"?: string | null,"id"?: string,"industry"?: string,"is_demo"?: boolean,"logo_url"?: string | null,"name"?: string,"onboarding_completed_at"?: string | null,"phone"?: string | null,"postal_code"?: string | null,"public_id"?: string,"status"?: string,"street"?: string | null,"suspended_reason"?: string | null,"updated_at"?: string,"website"?: string | null,"website_domain"?: never
                  }
                  Relationships: [
                    
                  ]
                },"channel_events": {
                  Row: {
                    "created_at": string,"event_hash": string,"provider": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_hash": string,"provider": string
                  }
                  Update: {
                    "created_at"?: string,"event_hash"?: string,"provider"?: string
                  }
                  Relationships: [
                    
                  ]
                },"channel_numbers": {
                  Row: {
                    "business_id": string,"channel": string,"created_at": string,"display_number": string,"external_id": string,"id": string,"is_active": boolean,"provider": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"channel": string,"created_at"?: string,"display_number"?: string,"external_id": string,"id"?: string,"is_active"?: boolean,"provider": string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"channel"?: string,"created_at"?: string,"display_number"?: string,"external_id"?: string,"id"?: string,"is_active"?: boolean,"provider"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "channel_numbers_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"contact_requests": {
                  Row: {
                    "company": string,"consent_given_at": string,"created_at": string,"email": string,"id": string,"message": string,"name": string,"phone": string | null,"status": string,"topic": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company"?: string,"consent_given_at": string,"created_at"?: string,"email": string,"id"?: string,"message": string,"name": string,"phone"?: string | null,"status"?: string,"topic"?: string
                  }
                  Update: {
                    "company"?: string,"consent_given_at"?: string,"created_at"?: string,"email"?: string,"id"?: string,"message"?: string,"name"?: string,"phone"?: string | null,"status"?: string,"topic"?: string
                  }
                  Relationships: [
                    
                  ]
                },"conversations": {
                  Row: {
                    "access_token_hash": string | null,"business_id": string,"channel": string,"consent_given_at": string | null,"created_at": string,"customer_id": string | null,"id": string,"last_message_at": string,"status": string,"taken_over_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "access_token_hash"?: string | null,"business_id": string,"channel"?: string,"consent_given_at"?: string | null,"created_at"?: string,"customer_id"?: string | null,"id"?: string,"last_message_at"?: string,"status"?: string,"taken_over_by"?: string | null
                  }
                  Update: {
                    "access_token_hash"?: string | null,"business_id"?: string,"channel"?: string,"consent_given_at"?: string | null,"created_at"?: string,"customer_id"?: string | null,"id"?: string,"last_message_at"?: string,"status"?: string,"taken_over_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_business_id_customer_id_fkey"
      columns: ["business_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "conversations_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_taken_over_by_fkey"
      columns: ["taken_over_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "business_id": string,"city": string | null,"created_at": string,"email": string | null,"feedback_consent_at": string | null,"feedback_consent_source": string | null,"id": string,"name": string,"notes": string,"phone": string | null,"postal_code": string | null,"source": string,"street": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"city"?: string | null,"created_at"?: string,"email"?: string | null,"feedback_consent_at"?: string | null,"feedback_consent_source"?: string | null,"id"?: string,"name": string,"notes"?: string,"phone"?: string | null,"postal_code"?: string | null,"source"?: string,"street"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"city"?: string | null,"created_at"?: string,"email"?: string | null,"feedback_consent_at"?: string | null,"feedback_consent_source"?: string | null,"id"?: string,"name"?: string,"notes"?: string,"phone"?: string | null,"postal_code"?: string | null,"source"?: string,"street"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"email_outbox": {
                  Row: {
                    "appointment_id": string | null,"attempts": number,"business_id": string,"created_at": string,"feedback_id": string | null,"id": string,"kind": string,"last_error": string | null,"lead_id": string | null,"locked_at": string | null,"next_attempt_at": string,"notification_id": string | null,"previous_starts_at": string | null,"provider_message_id": string | null,"sent_at": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"attempts"?: number,"business_id": string,"created_at"?: string,"feedback_id"?: string | null,"id"?: string,"kind": string,"last_error"?: string | null,"lead_id"?: string | null,"locked_at"?: string | null,"next_attempt_at"?: string,"notification_id"?: string | null,"previous_starts_at"?: string | null,"provider_message_id"?: string | null,"sent_at"?: string | null,"status"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"attempts"?: number,"business_id"?: string,"created_at"?: string,"feedback_id"?: string | null,"id"?: string,"kind"?: string,"last_error"?: string | null,"lead_id"?: string | null,"locked_at"?: string | null,"next_attempt_at"?: string,"notification_id"?: string | null,"previous_starts_at"?: string | null,"provider_message_id"?: string | null,"sent_at"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_outbox_appointment_fk"
      columns: ["business_id","appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "email_outbox_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_outbox_feedback_id_fkey"
      columns: ["feedback_id"]
isOneToOne: false
      referencedRelation: "feedback"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_outbox_lead_fk"
      columns: ["business_id","lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "email_outbox_notification_id_fkey"
      columns: ["notification_id"]
isOneToOne: false
      referencedRelation: "notifications"
      referencedColumns: ["id"]
    }
                  ]
                },"error_logs": {
                  Row: {
                    "business_id": string | null,"context": NonNullable<Json>,"created_at": string,"id": number,"message": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id"?: string | null,"context"?: NonNullable<Json>,"created_at"?: string,"id"?: never,"message": string,"source": string
                  }
                  Update: {
                    "business_id"?: string | null,"context"?: NonNullable<Json>,"created_at"?: string,"id"?: never,"message"?: string,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "error_logs_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"feedback": {
                  Row: {
                    "business_id": string,"comment": string | null,"created_at": string,"created_by": string | null,"customer_id": string | null,"expires_at": string,"google_redirect_at": string | null,"id": string,"lead_id": string | null,"rating": number | null,"requested_at": string,"submitted_at": string | null,"suggestion": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"comment"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"expires_at"?: string,"google_redirect_at"?: string | null,"id"?: string,"lead_id"?: string | null,"rating"?: number | null,"requested_at"?: string,"submitted_at"?: string | null,"suggestion"?: string | null,"token_hash": string
                  }
                  Update: {
                    "business_id"?: string,"comment"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"expires_at"?: string,"google_redirect_at"?: string | null,"id"?: string,"lead_id"?: string | null,"rating"?: number | null,"requested_at"?: string,"submitted_at"?: string | null,"suggestion"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "feedback_business_id_customer_id_fkey"
      columns: ["business_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "feedback_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "feedback_business_id_lead_id_fkey"
      columns: ["business_id","lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "feedback_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"integration_secrets": {
                  Row: {
                    "business_id": string,"ciphertext": string,"created_at": string,"key_version": number,"provider": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"ciphertext": string,"created_at"?: string,"key_version"?: number,"provider": string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"ciphertext"?: string,"created_at"?: string,"key_version"?: number,"provider"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_secrets_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"integrations": {
                  Row: {
                    "business_id": string,"connected_at": string | null,"id": string,"last_error": string | null,"metadata": NonNullable<Json>,"provider": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"connected_at"?: string | null,"id"?: string,"last_error"?: string | null,"metadata"?: NonNullable<Json>,"provider": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"connected_at"?: string | null,"id"?: string,"last_error"?: string | null,"metadata"?: NonNullable<Json>,"provider"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integrations_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_items": {
                  Row: {
                    "business_id": string,"description": string,"id": string,"invoice_id": string,"kind": string,"position": number,"quantity": number,"unit": string,"unit_price_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"description": string,"id"?: string,"invoice_id": string,"kind"?: string,"position"?: number,"quantity"?: number,"unit"?: string,"unit_price_cents"?: number
                  }
                  Update: {
                    "business_id"?: string,"description"?: string,"id"?: string,"invoice_id"?: string,"kind"?: string,"position"?: number,"quantity"?: number,"unit"?: string,"unit_price_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_items_business_id_invoice_id_fkey"
      columns: ["business_id","invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["business_id","id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "approved_at": string | null,"approved_by": string | null,"business_id": string,"created_at": string,"created_by": string | null,"customer_id": string | null,"due_date": string | null,"id": string,"lead_id": string | null,"net_total_cents": number,"notes": string,"number": string | null,"offer_id": string | null,"service_date": string | null,"status": string,"title": string,"updated_at": string,"vat_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"business_id": string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"due_date"?: string | null,"id"?: string,"lead_id"?: string | null,"net_total_cents"?: number,"notes"?: string,"number"?: string | null,"offer_id"?: string | null,"service_date"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string,"vat_rate"?: number
                  }
                  Update: {
                    "approved_at"?: string | null,"approved_by"?: string | null,"business_id"?: string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"due_date"?: string | null,"id"?: string,"lead_id"?: string | null,"net_total_cents"?: number,"notes"?: string,"number"?: string | null,"offer_id"?: string | null,"service_date"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string,"vat_rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_business_id_customer_id_fkey"
      columns: ["business_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "invoices_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_business_id_offer_id_fkey"
      columns: ["business_id","offer_id"]
isOneToOne: false
      referencedRelation: "offers"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "invoices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_lead_fk"
      columns: ["business_id","lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["business_id","id"]
    }
                  ]
                },"knowledge_documents": {
                  Row: {
                    "business_id": string,"content": string,"created_at": string,"created_by": string | null,"id": string,"is_published": boolean,"kind": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"content": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_published"?: boolean,"kind"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"content"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_published"?: boolean,"kind"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "knowledge_documents_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "knowledge_documents_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"leads": {
                  Row: {
                    "assigned_to": string | null,"business_id": string,"completed_at": string | null,"concern": string,"conversation_id": string | null,"created_at": string,"customer_id": string | null,"customer_name": string,"email": string | null,"id": string,"phone": string | null,"preferred_time": string | null,"source": string,"status": string,"updated_at": string,"won_value_cents": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"business_id": string,"completed_at"?: string | null,"concern": string,"conversation_id"?: string | null,"created_at"?: string,"customer_id"?: string | null,"customer_name": string,"email"?: string | null,"id"?: string,"phone"?: string | null,"preferred_time"?: string | null,"source"?: string,"status"?: string,"updated_at"?: string,"won_value_cents"?: number | null
                  }
                  Update: {
                    "assigned_to"?: string | null,"business_id"?: string,"completed_at"?: string | null,"concern"?: string,"conversation_id"?: string | null,"created_at"?: string,"customer_id"?: string | null,"customer_name"?: string,"email"?: string | null,"id"?: string,"phone"?: string | null,"preferred_time"?: string | null,"source"?: string,"status"?: string,"updated_at"?: string,"won_value_cents"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "leads_assigned_to_fkey"
      columns: ["assigned_to"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "leads_business_id_conversation_id_fkey"
      columns: ["business_id","conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "leads_business_id_customer_id_fkey"
      columns: ["business_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "leads_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"mail_accounts": {
                  Row: {
                    "business_id": string,"created_at": string,"display_name": string | null,"email_address": string,"id": string,"imap_host": string,"imap_port": number,"last_error": string | null,"last_sync_at": string | null,"last_uid": number,"provider": string,"smtp_host": string,"smtp_port": number,"status": string,"uid_validity": number | null,"updated_at": string,"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"display_name"?: string | null,"email_address": string,"id"?: string,"imap_host": string,"imap_port": number,"last_error"?: string | null,"last_sync_at"?: string | null,"last_uid"?: number,"provider"?: string,"smtp_host": string,"smtp_port": number,"status"?: string,"uid_validity"?: number | null,"updated_at"?: string,"username": string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"display_name"?: string | null,"email_address"?: string,"id"?: string,"imap_host"?: string,"imap_port"?: number,"last_error"?: string | null,"last_sync_at"?: string | null,"last_uid"?: number,"provider"?: string,"smtp_host"?: string,"smtp_port"?: number,"status"?: string,"uid_validity"?: number | null,"updated_at"?: string,"username"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mail_accounts_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"mail_drafts": {
                  Row: {
                    "body": string,"business_id": string,"created_at": string,"created_by": string | null,"error": string | null,"id": string,"message_id": string,"sent_at": string | null,"sent_by": string | null,"source": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"business_id": string,"created_at"?: string,"created_by"?: string | null,"error"?: string | null,"id"?: string,"message_id": string,"sent_at"?: string | null,"sent_by"?: string | null,"source": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"business_id"?: string,"created_at"?: string,"created_by"?: string | null,"error"?: string | null,"id"?: string,"message_id"?: string,"sent_at"?: string | null,"sent_by"?: string | null,"source"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mail_drafts_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mail_drafts_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mail_drafts_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "mail_messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mail_drafts_message_same_business"
      columns: ["message_id","business_id"]
isOneToOne: false
      referencedRelation: "mail_messages"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "mail_drafts_sent_by_fkey"
      columns: ["sent_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"mail_messages": {
                  Row: {
                    "account_id": string,"ai_checked_at": string | null,"ai_state": string,"ai_summary": string | null,"attachment_names": (string)[],"body_text": string,"business_id": string,"category": string,"created_at": string,"from_address": string,"from_name": string | null,"id": string,"important": boolean,"important_reasons": (string)[],"is_bulk": boolean,"message_id": string | null,"received_at": string,"references_header": string | null,"reply_to": string | null,"rule_reasons": (string)[],"status": string,"subject": string,"uid": number,"uid_validity": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"ai_checked_at"?: string | null,"ai_state"?: string,"ai_summary"?: string | null,"attachment_names"?: (string)[],"body_text"?: string,"business_id": string,"category"?: string,"created_at"?: string,"from_address": string,"from_name"?: string | null,"id"?: string,"important"?: boolean,"important_reasons"?: (string)[],"is_bulk"?: boolean,"message_id"?: string | null,"received_at": string,"references_header"?: string | null,"reply_to"?: string | null,"rule_reasons"?: (string)[],"status"?: string,"subject"?: string,"uid": number,"uid_validity": number,"updated_at"?: string
                  }
                  Update: {
                    "account_id"?: string,"ai_checked_at"?: string | null,"ai_state"?: string,"ai_summary"?: string | null,"attachment_names"?: (string)[],"body_text"?: string,"business_id"?: string,"category"?: string,"created_at"?: string,"from_address"?: string,"from_name"?: string | null,"id"?: string,"important"?: boolean,"important_reasons"?: (string)[],"is_bulk"?: boolean,"message_id"?: string | null,"received_at"?: string,"references_header"?: string | null,"reply_to"?: string | null,"rule_reasons"?: (string)[],"status"?: string,"subject"?: string,"uid"?: number,"uid_validity"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mail_messages_account_id_fkey"
      columns: ["account_id"]
isOneToOne: false
      referencedRelation: "mail_accounts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mail_messages_account_same_business"
      columns: ["account_id","business_id"]
isOneToOne: false
      referencedRelation: "mail_accounts"
      referencedColumns: ["id","business_id"]
    },{
      foreignKeyName: "mail_messages_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "author_id": string | null,"business_id": string,"content": string,"conversation_id": string,"created_at": string,"id": string,"metadata": NonNullable<Json>,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"business_id": string,"content": string,"conversation_id": string,"created_at"?: string,"id"?: string,"metadata"?: NonNullable<Json>,"role": string
                  }
                  Update: {
                    "author_id"?: string | null,"business_id"?: string,"content"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"metadata"?: NonNullable<Json>,"role"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_business_id_conversation_id_fkey"
      columns: ["business_id","conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "messages_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"mfa_recovery_codes": {
                  Row: {
                    "code_hash": string,"created_at": string,"id": string,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_hash": string,"created_at"?: string,"id"?: string,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "code_hash"?: string,"created_at"?: string,"id"?: string,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "body": string,"business_id": string,"created_at": string,"id": string,"link": string | null,"pushed_at": string | null,"read_at": string | null,"title": string,"type": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"business_id": string,"created_at"?: string,"id"?: string,"link"?: string | null,"pushed_at"?: string | null,"read_at"?: string | null,"title": string,"type": string,"user_id"?: string | null
                  }
                  Update: {
                    "body"?: string,"business_id"?: string,"created_at"?: string,"id"?: string,"link"?: string | null,"pushed_at"?: string | null,"read_at"?: string | null,"title"?: string,"type"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"offer_items": {
                  Row: {
                    "business_id": string,"description": string,"id": string,"kind": string,"offer_id": string,"position": number,"quantity": number,"unit": string,"unit_price_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"description": string,"id"?: string,"kind"?: string,"offer_id": string,"position"?: number,"quantity"?: number,"unit"?: string,"unit_price_cents"?: number
                  }
                  Update: {
                    "business_id"?: string,"description"?: string,"id"?: string,"kind"?: string,"offer_id"?: string,"position"?: number,"quantity"?: number,"unit"?: string,"unit_price_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "offer_items_business_id_offer_id_fkey"
      columns: ["business_id","offer_id"]
isOneToOne: false
      referencedRelation: "offers"
      referencedColumns: ["business_id","id"]
    }
                  ]
                },"offers": {
                  Row: {
                    "ai_generated": boolean,"approved_at": string | null,"approved_by": string | null,"business_id": string,"created_at": string,"created_by": string | null,"customer_id": string | null,"description": string,"id": string,"lead_id": string | null,"net_total_cents": number,"number": string | null,"status": string,"title": string,"updated_at": string,"valid_until": string | null,"vat_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_generated"?: boolean,"approved_at"?: string | null,"approved_by"?: string | null,"business_id": string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"description"?: string,"id"?: string,"lead_id"?: string | null,"net_total_cents"?: number,"number"?: string | null,"status"?: string,"title": string,"updated_at"?: string,"valid_until"?: string | null,"vat_rate"?: number
                  }
                  Update: {
                    "ai_generated"?: boolean,"approved_at"?: string | null,"approved_by"?: string | null,"business_id"?: string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"description"?: string,"id"?: string,"lead_id"?: string | null,"net_total_cents"?: number,"number"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string,"valid_until"?: string | null,"vat_rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "offers_approved_by_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "offers_business_id_customer_id_fkey"
      columns: ["business_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "offers_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "offers_business_id_lead_id_fkey"
      columns: ["business_id","lead_id"]
isOneToOne: false
      referencedRelation: "leads"
      referencedColumns: ["business_id","id"]
    },{
      foreignKeyName: "offers_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "currency": string,"description": string,"features": (string)[],"id": string,"is_active": boolean,"name": string,"price_cents": number | null,"sort_order": number,"stripe_price_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "currency"?: string,"description"?: string,"features"?: (string)[],"id": string,"is_active"?: boolean,"name": string,"price_cents"?: number | null,"sort_order"?: number,"stripe_price_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "currency"?: string,"description"?: string,"features"?: (string)[],"id"?: string,"is_active"?: boolean,"name"?: string,"price_cents"?: number | null,"sort_order"?: number,"stripe_price_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"business_id": string,"created_at": string,"device_label": string,"endpoint": string,"failures": number,"id": string,"last_success_at": string | null,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"business_id": string,"created_at"?: string,"device_label"?: string,"endpoint": string,"failures"?: number,"id"?: string,"last_success_at"?: string | null,"p256dh": string,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"business_id"?: string,"created_at"?: string,"device_label"?: string,"endpoint"?: string,"failures"?: number,"id"?: string,"last_success_at"?: string | null,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"services": {
                  Row: {
                    "business_id": string,"created_at": string,"description": string,"duration_minutes": number | null,"id": string,"is_active": boolean,"name": string,"price_info": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"description"?: string,"duration_minutes"?: number | null,"id"?: string,"is_active"?: boolean,"name": string,"price_info"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"description"?: string,"duration_minutes"?: number | null,"id"?: string,"is_active"?: boolean,"name"?: string,"price_info"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"stripe_events": {
                  Row: {
                    "id": string,"processed_at": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id": string,"processed_at"?: string,"type": string
                  }
                  Update: {
                    "id"?: string,"processed_at"?: string,"type"?: string
                  }
                  Relationships: [
                    
                  ]
                },"subscriptions": {
                  Row: {
                    "business_id": string,"cancel_at_period_end": boolean,"card_verified_at": string | null,"created_at": string,"current_period_end": string | null,"id": string,"plan_id": string,"status": string,"stripe_customer_id": string | null,"stripe_subscription_id": string | null,"trial_denied_reason": string | null,"trial_ends_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"cancel_at_period_end"?: boolean,"card_verified_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"id"?: string,"plan_id": string,"status"?: string,"stripe_customer_id"?: string | null,"stripe_subscription_id"?: string | null,"trial_denied_reason"?: string | null,"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "business_id"?: string,"cancel_at_period_end"?: boolean,"card_verified_at"?: string | null,"created_at"?: string,"current_period_end"?: string | null,"id"?: string,"plan_id"?: string,"status"?: string,"stripe_customer_id"?: string | null,"stripe_subscription_id"?: string | null,"trial_denied_reason"?: string | null,"trial_ends_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscriptions_business_id_fkey"
      columns: ["business_id"]
isOneToOne: true
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "subscriptions_plan_id_fkey"
      columns: ["plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["id"]
    }
                  ]
                },"support_tickets": {
                  Row: {
                    "admin_note": string | null,"body": string,"business_id": string,"created_at": string,"created_by": string | null,"id": string,"status": string,"subject": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_note"?: string | null,"body": string,"business_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"status"?: string,"subject": string,"updated_at"?: string
                  }
                  Update: {
                    "admin_note"?: string | null,"body"?: string,"business_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"status"?: string,"subject"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_tickets_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "support_tickets_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "users"
      referencedColumns: ["id"]
    }
                  ]
                },"time_off": {
                  Row: {
                    "business_id": string,"created_at": string,"ends_at": string,"id": string,"reason": string,"starts_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"ends_at": string,"id"?: string,"reason"?: string,"starts_at": string
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"ends_at"?: string,"id"?: string,"reason"?: string,"starts_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "time_off_business_id_fkey"
      columns: ["business_id"]
isOneToOne: false
      referencedRelation: "businesses"
      referencedColumns: ["id"]
    }
                  ]
                },"users": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name"?: string,"id": string,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_create_business":
{ Args: { "p_admin": string,"p_city": string,"p_contact_name": string,"p_email": string,"p_industry": string,"p_name": string,"p_owner": string,"p_phone": string,"p_postal_code": string,"p_street": string,"p_trial_without_card"?: boolean,"p_website": string }; Returns: string
                           },
"admin_create_demo_business":
{ Args: { "p_admin": string,"p_owner": string }; Returns: string
                           },
"approve_business":
{ Args: { "p_admin": string,"p_business_id": string }; Returns: boolean
                           },
"business_duplicates":
{ Args: { "p_business_id": string }; Returns: {
              "id": string,"name": string,"reasons": (string)[],"status": string
            }[]
                           },
"channel_claim_event":
{ Args: { "p_event_hash": string,"p_provider": string }; Returns: boolean
                           },
"channel_open_conversation":
{ Args: { "p_channel": string,"p_greeting": string,"p_idle_hours"?: number,"p_public_id": string,"p_token_hash": string }; Returns: Json
                           },
"channel_resolve":
{ Args: { "p_external_id": string,"p_provider": string }; Returns: Json
                           },
"channel_save_contact":
{ Args: { "p_concern": string,"p_conversation_id": string,"p_name": string,"p_phone": string,"p_public_id": string,"p_status"?: string,"p_token_hash": string }; Returns: Json
                           },
"claim_email_outbox":
{ Args: { "p_limit"?: number }; Returns: {
              "appointment_id": string | null,
"attempts": number,
"business_id": string,
"created_at": string,
"feedback_id": string | null,
"id": string,
"kind": string,
"last_error": string | null,
"lead_id": string | null,
"locked_at": string | null,
"next_attempt_at": string,
"notification_id": string | null,
"previous_starts_at": string | null,
"provider_message_id": string | null,
"sent_at": string | null,
"status": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "email_outbox"
        isOneToOne: false
        isSetofReturn: true
      } },
"claim_push_notifications":
{ Args: { "p_limit"?: number }; Returns: {
              "business_id": string,"id": string,"link": string,"type": string,"user_id": string
            }[]
                           },
"conversation_activity":
{ Args: { "p_business_id": string,"p_from": string,"p_to": string }; Returns: {
              "ai_replied": boolean,"channel": string,"conversation_id": string,"created_at": string
            }[]
                           },
"create_business":
{ Args: { "p_city": string,"p_contact_name": string,"p_email": string,"p_industry": string,"p_name": string,"p_phone": string,"p_postal_code": string,"p_street": string,"p_website"?: string }; Returns: string
                           },
"create_owner_invite":
{ Args: { "p_admin": string,"p_business_id": string,"p_token_hash": string }; Returns: string
                           },
"due_auto_feedback":
{ Args: { "p_limit"?: number }; Returns: {
              "business_email": string,"business_id": string,"business_name": string,"customer_id": string,"email": string,"lead_id": string
            }[]
                           },
"hook_mfa_verification_attempt":
{ Args: { "event": Json }; Returns: Json
                           },
"lead_funnel":
{ Args: { "p_business_id": string,"p_from": string,"p_to": string }; Returns: {
              "leads": number,"paid_cents": number,"revenue_cents": number,"source": string,"with_appointment": number,"won": number
            }[]
                           },
"lead_outcomes":
{ Args: { "p_business_id": string,"p_from": string,"p_to": string }; Returns: {
              "created_at": string,"has_appointment": boolean,"is_won": boolean,"lead_id": string,"paid_cents": number,"revenue_cents": number,"source": string
            }[]
                           },
"owner_invite_status":
{ Args: { "p_business_id": string }; Returns: {
              "created_at": string,"expires_at": string,"revoked_at": string,"used_at": string
            }[]
                           },
"purge_expired_conversations":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"rate_limit_hit":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"redeem_owner_invite":
{ Args: { "p_token_hash": string }; Returns: {
              "business_id": string,"user_id": string
            }[]
                           },
"reset_demo_business":
{ Args: { "p_business_id": string,"p_data": Json }; Returns: undefined
                           },
"start_trial":
{ Args: { "p_business_id": string,"p_card_hash": string }; Returns: string
                           },
"widget_add_customer_message":
{ Args: { "p_content": string,"p_conversation_id": string,"p_public_id": string,"p_token_hash": string }; Returns: Json
                           },
"widget_authorize":
{ Args: { "p_conversation_id": string,"p_public_id": string,"p_token_hash": string }; Returns: Json
                           },
"widget_busy":
{ Args: { "p_public_id": string,"p_until": string }; Returns: Json
                           },
"widget_flag_callback":
{ Args: { "p_conversation_id": string,"p_public_id": string,"p_token_hash": string }; Returns: undefined
                           },
"widget_knowledge":
{ Args: { "p_public_id": string }; Returns: Json
                           },
"widget_lead":
{ Args: { "p_conversation_id": string,"p_public_id": string,"p_token_hash": string }; Returns: Json
                           },
"widget_list_messages":
{ Args: { "p_after"?: string,"p_conversation_id": string,"p_public_id": string,"p_token_hash": string }; Returns: Json
                           },
"widget_notify_handoff":
{ Args: { "p_body": string,"p_conversation_id": string,"p_public_id": string,"p_title": string,"p_token_hash": string }; Returns: undefined
                           },
"widget_record_reply":
{ Args: { "p_content": string,"p_conversation_id": string,"p_input_tokens": number,"p_metadata": Json,"p_model": string,"p_outcome": string,"p_output_tokens": number,"p_provider": string,"p_public_id": string,"p_token_hash": string }; Returns: undefined
                           },
"widget_request_appointment":
{ Args: { "p_conversation_id": string,"p_end": string,"p_public_id": string,"p_service_id"?: string,"p_start": string,"p_token_hash": string }; Returns: Json
                           },
"widget_resolve":
{ Args: { "p_public_id": string }; Returns: Json
                           },
"widget_save_contact":
{ Args: { "p_city": string,"p_concern": string,"p_conversation_id": string,"p_email": string,"p_feedback_consent"?: boolean,"p_name": string,"p_phone": string,"p_public_id": string,"p_status"?: string,"p_token_hash": string }; Returns: Json
                           },
"widget_service_duration":
{ Args: { "p_public_id": string,"p_service_id": string }; Returns: number
                           },
"widget_start_conversation":
{ Args: { "p_public_id": string,"p_token_hash": string }; Returns: string
                           }
          }
          Enums: {
            [_ in never]: never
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
  "public": {
          Enums: {
            
          }
        }
} as const
