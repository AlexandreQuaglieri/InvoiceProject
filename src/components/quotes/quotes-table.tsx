'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  MoreHorizontal,
  Trash2,
  Eye,
  Send,
  CheckCircle,
  Clock,
  XCircle,
  FileText,
  RefreshCw,
} from 'lucide-react'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

import {
  deleteQuote,
  updateQuoteStatus,
  convertQuoteToInvoice,
} from '@/actions/quotes'
import { useLiveQuotes, useLiveStoreActions } from '@/lib/realtime'
import type { QuoteWithRelations, QuoteStatus } from '@/types/database'

const statusConfig: Record<QuoteStatus, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline'; icon: React.ComponentType<{ className?: string }> }> = {
  draft: { label: 'Brouillon', variant: 'secondary', icon: Clock },
  sent: { label: 'Envoyé', variant: 'default', icon: Send },
  accepted: { label: 'Accepté', variant: 'default', icon: CheckCircle },
  rejected: { label: 'Refusé', variant: 'destructive', icon: XCircle },
  expired: { label: 'Expiré', variant: 'outline', icon: Clock },
  converted: { label: 'Converti', variant: 'default', icon: FileText },
}

export function QuotesTable() {
  const t = useTranslations()
  const router = useRouter()
  const quotes = useLiveQuotes()
  const { upsertQuote, removeQuote, upsertInvoice } = useLiveStoreActions()
  const [, startTransition] = useTransition()
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [convertingId, setConvertingId] = useState<string | null>(null)

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
    }).format(amount)
  }

  const formatDate = (date: string) => {
    return new Intl.DateTimeFormat('fr-FR').format(new Date(date))
  }

  // Suppression optimiste : retrait immédiat du store, rollback si le serveur échoue.
  const handleDelete = () => {
    if (!deleteId) return
    const prev = quotes.find((q) => q.id === deleteId)
    if (!prev) {
      setDeleteId(null)
      return
    }

    removeQuote(prev.id)
    setDeleteId(null)
    startTransition(async () => {
      try {
        const result = await deleteQuote(prev.id)
        if (result.success) {
          toast.success('Devis supprimé')
        } else {
          upsertQuote(prev)
          toast.error(result.error || 'Erreur lors de la suppression')
        }
      } catch (error) {
        console.error('Suppression du devis échouée', error)
        upsertQuote(prev)
        toast.error('Erreur lors de la suppression')
      }
    })
  }

  // Changement de statut optimiste : l'UI bouge tout de suite, rollback en cas d'erreur.
  // NE PAS modifier updated_at (l'event Realtime, plus frais, doit gagner).
  const handleStatusChange = (quote: QuoteWithRelations, status: QuoteStatus) => {
    const prev = quote
    upsertQuote({ ...quote, status })
    startTransition(async () => {
      try {
        const result = await updateQuoteStatus(quote.id, status)
        if (result.success) {
          if (result.quote) upsertQuote(result.quote)
          toast.success('Statut mis à jour')
        } else {
          upsertQuote(prev)
          toast.error(result.error || 'Erreur lors de la mise à jour')
        }
      } catch (error) {
        console.error('Mise à jour du statut du devis échouée', error)
        upsertQuote(prev)
        toast.error('Erreur lors de la mise à jour')
      }
    })
  }

  // Conversion : write-through du devis converti et de la facture créée renvoyés par l'action.
  const handleConvert = async (id: string) => {
    setConvertingId(id)
    try {
      const result = await convertQuoteToInvoice(id)
      if (result.success && result.invoiceId) {
        if (result.quote) upsertQuote(result.quote)
        if (result.invoice) upsertInvoice(result.invoice)
        toast.success('Devis converti en facture')
        router.push(`/invoices/${result.invoiceId}`)
      } else {
        toast.error(result.error || 'Erreur lors de la conversion')
      }
    } catch (error) {
      console.error('Conversion du devis en facture échouée', error)
      toast.error('Erreur lors de la conversion')
    } finally {
      setConvertingId(null)
    }
  }

  // Menu d'actions partagé entre le tableau (bureau) et les cartes (mobile)
  const renderActions = (quote: QuoteWithRelations) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => router.push(`/quotes/${quote.id}`)}
          >
            <Eye className="mr-2 h-4 w-4" />
            Voir
          </DropdownMenuItem>

          {quote.status === 'draft' && (
            <DropdownMenuItem
              onClick={() => handleStatusChange(quote, 'sent')}
            >
              <Send className="mr-2 h-4 w-4" />
              Marquer comme envoyé
            </DropdownMenuItem>
          )}

          {quote.status === 'sent' && (
            <>
              <DropdownMenuItem
                onClick={() => handleStatusChange(quote, 'accepted')}
              >
                <CheckCircle className="mr-2 h-4 w-4" />
                Marquer comme accepté
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => handleStatusChange(quote, 'rejected')}
              >
                <XCircle className="mr-2 h-4 w-4" />
                Marquer comme refusé
              </DropdownMenuItem>
            </>
          )}

          {(quote.status === 'accepted' || quote.status === 'sent') && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => handleConvert(quote.id)}
                disabled={convertingId === quote.id}
              >
                {convertingId === quote.id ? (
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <FileText className="mr-2 h-4 w-4" />
                )}
                Convertir en facture
              </DropdownMenuItem>
            </>
          )}

          {quote.status !== 'converted' && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                onClick={() => setDeleteId(quote.id)}
              >
                <Trash2 className="mr-2 h-4 w-4" />
                {t('common.delete')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
  )

  if (quotes.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">Aucun devis pour le moment.</p>
      </div>
    )
  }

  return (
    <>
      {/* Mobile : une carte par devis, l'essentiel lisible sans défilement horizontal */}
      <ul className="space-y-2 md:hidden">
        {quotes.map((quote) => {
          const status = statusConfig[quote.status]
          const StatusIcon = status.icon
          const isExpired = new Date(quote.validity_date) < new Date() && quote.status !== 'converted' && quote.status !== 'accepted'
          return (
            <li key={quote.id} className="flex items-start gap-2 rounded-lg border p-3">
              <Link
                href={`/quotes/${quote.id}`}
                className="min-w-0 flex-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-medium">{quote.quote_number}</span>
                  <span className="shrink-0 font-medium">{formatCurrency(quote.total)}</span>
                </div>
                <p className="truncate text-sm text-muted-foreground">{quote.client?.name || '-'}</p>
                <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                  <Badge variant={isExpired ? 'destructive' : status.variant} className="gap-1">
                    <StatusIcon className="h-3 w-3" />
                    {isExpired ? 'Expiré' : status.label}
                  </Badge>
                  <span className="ml-auto">{formatDate(quote.issue_date)}</span>
                </div>
              </Link>
              {renderActions(quote)}
            </li>
          )
        })}
      </ul>

      <div className="hidden md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('quotes.number')}</TableHead>
            <TableHead>{t('quotes.client')}</TableHead>
            <TableHead>{t('quotes.issueDate')}</TableHead>
            <TableHead>{t('quotes.validityDate')}</TableHead>
            <TableHead>{t('quotes.status')}</TableHead>
            <TableHead className="text-right">{t('quotes.total')}</TableHead>
            <TableHead className="w-[50px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {quotes.map((quote) => {
            const status = statusConfig[quote.status]
            const StatusIcon = status.icon
            const isExpired = new Date(quote.validity_date) < new Date() && quote.status !== 'converted' && quote.status !== 'accepted'

            return (
              <TableRow key={quote.id}>
                <TableCell className="font-medium">{quote.quote_number}</TableCell>
                <TableCell>{quote.client?.name || '-'}</TableCell>
                <TableCell>{formatDate(quote.issue_date)}</TableCell>
                <TableCell className={isExpired ? 'text-destructive' : ''}>
                  {formatDate(quote.validity_date)}
                </TableCell>
                <TableCell>
                  <Badge variant={isExpired && quote.status !== 'converted' ? 'destructive' : status.variant} className="gap-1">
                    <StatusIcon className="h-3 w-3" />
                    {isExpired && quote.status !== 'converted' && quote.status !== 'accepted' ? 'Expiré' : status.label}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-medium">
                  {formatCurrency(quote.total)}
                </TableCell>
                <TableCell>
                  {renderActions(quote)}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      </div>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le devis ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est irréversible. Le devis sera définitivement supprimé.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
