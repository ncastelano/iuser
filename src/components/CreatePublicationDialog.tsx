'use client'

// Publicações agora são flash: "Nova publicação" abre o postar flash da loja.
import { useEffect } from 'react'

interface CreatePublicationDialogProps {
    open: boolean
    onClose: () => void
    storeId: string
    storeWhatsapp?: string | null
    showWhatsapp?: boolean
    onCreated: () => void
}

export default function CreatePublicationDialog({ open, onClose, storeId }: CreatePublicationDialogProps) {
    useEffect(() => {
        if (!open) return
        onClose()
        window.location.assign(`/flash?novo=1${storeId ? `&loja=${storeId}` : ''}`)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])
    return null
}
