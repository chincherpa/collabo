-- =====================================================================
-- Backlog aus der Mindmap „Warenwirtschaft – 2 Mandanten“
-- Einmalig im Supabase SQL Editor ausführen. Mehrfaches Ausführen ist
-- unschädlich: Karten mit bereits vorhandenem Titel werden übersprungen.
--
-- Reihenfolge = sinnvolle Umsetzungsreihenfolge (Grundlagen → Stammdaten →
-- Einkauf/Bestand → Verkauf → Produktion → Buchhaltung → Auswertungen → Online).
-- Pro Bereich eine Kartenfarbe; grüne Zettel der Mindmap (Erweiterungen/Ideen)
-- stehen jeweils hinter den Grundfunktionen ihres Bereichs.
-- =====================================================================
begin;

-- Keine 38 Einzel-Benachrichtigungen erzeugen
alter table public.tasks disable trigger tasks_notify;

-- Projekt „Warenwirtschaft“ anlegen, falls es noch nicht existiert
-- (neu angelegt hat es keine Mitglieder → danach in der App unter ⚙ Einstellungen zuweisen)
insert into public.projects (name)
select 'Warenwirtschaft'
where not exists (select 1 from public.projects where name = 'Warenwirtschaft');

insert into public.tasks (project_id, title, description, status, color, position)
select (select id from public.projects where name = 'Warenwirtschaft' order by created_at limit 1),
       d.title, d.description, 'backlog', d.color, d.pos * 1000
from (values
  -- Grundlagen ------------------------------------------------------
  (1, 'Grundlagen: Mandantenfähigkeit (2 Mandanten)', '#64748b',
   E'Alle Stamm- und Bewegungsdaten, Belege und Auswertungen sind einem Mandanten zugeordnet; Umschalten zwischen den beiden Mandanten in der Oberfläche.\n\nVoraussetzung für alle weiteren Module.\n\nMindmap: Titel „Warenwirtschaft – 2 Mandanten“'),

  -- Stammdaten -----------------------------------------------------
  (2, 'Stammdaten: Pflanzen', '#3b82f6', E'Pflanzen-/Artikelstamm (Sorten, Topfgrößen, Preise …). Grundlage für Bestand, Etiketten, Verkauf und Webshop-Export.\n\nMindmap: Stammdaten'),
  (3, 'Stammdaten: Material', '#3b82f6', E'Materialstamm (Töpfe, Erde, Zubehör …).\n\nMindmap: Stammdaten'),
  (4, 'Stammdaten: Kunden', '#3b82f6', E'Kundenstamm inkl. Adressen und Konditionen. Grundlage für Angebote, Aufträge und Rechnungen.\n\nMindmap: Stammdaten'),
  (5, 'Stammdaten: Mitarbeiter', '#3b82f6', E'Mitarbeiterstamm. Grundlage für Zeiterfassung sowie Lohn & Gehalt.\n\nMindmap: Stammdaten'),

  -- Einkauf --------------------------------------------------------
  (6, 'Einkauf: Zukauf bei Kollegen / Gärtnereien', '#14b8a6', E'Bestellungen und Wareneingang von Kollegen bzw. anderen Gärtnereien.\n\nMindmap: Einkauf'),
  (7, 'Einkauf: Jungpflanzen', '#14b8a6', E'Einkauf von Jungpflanzen inkl. Übernahme in den Bestand.\n\nMindmap: Einkauf'),

  -- Etikettierung & Bestandspflege ---------------------------------
  (8, 'Bestand: Pflanzenbestand verwalten (Büro)', '#22c55e', E'Bestandsverwaltung am Büro-Arbeitsplatz.\n\nMindmap: Etikettierung & Bestandspflege'),
  (9, 'Bestand: Pflanzen zählen & bewerten (mobil / PDA)', '#22c55e', E'Inventur/Bestandsaufnahme mobil im Quartier mit PDA.\n\nMindmap: Etikettierung & Bestandspflege'),
  (10, 'Etiketten: Quartiersetiketten', '#22c55e', E'Etiketten für Quartiere/Stellflächen.\n\nMindmap: Etikettierung & Bestandspflege › Etiketten'),
  (11, 'Etiketten: Bestandsetiketten', '#22c55e', E'Etiketten für Bestandspositionen.\n\nMindmap: Etikettierung & Bestandspflege › Etiketten'),
  (12, 'Etiketten: Versandetiketten', '#22c55e', E'Etiketten für den Versand.\n\nMindmap: Etikettierung & Bestandspflege › Etiketten'),
  (13, 'Bestand: Scannen per PDA (QR-/Barcode) oder Eingabe von Hand', '#22c55e', E'Erweiterung: Erfassung per Scan von QR- oder Barcode mit dem PDA, alternativ manuelle Eingabe.\n\nMindmap: Etikettierung & Bestandspflege (grüner Zettel)'),

  -- Verkauf --------------------------------------------------------
  (14, 'Verkauf: Angebote', '#f97316', E'Angebote erstellen und verwalten.\n\nMindmap: Verkauf'),
  (15, 'Verkauf: Aufträge', '#f97316', E'Aufträge (auch aus Angeboten) erfassen und verwalten.\n\nMindmap: Verkauf'),
  (16, 'Verkauf: Packzettel', '#f97316', E'Packzettel zu Aufträgen erzeugen.\n\nMindmap: Verkauf'),
  (17, 'Verkauf: Lieferschein', '#f97316', E'Lieferscheine zu Aufträgen erzeugen.\n\nMindmap: Verkauf'),
  (18, 'Verkauf: Kontaktloses Ausliefern', '#f97316', E'Erweiterung: kontaktlose Auslieferung abbilden.\n\nMindmap: Verkauf › Ausliefern (grüner Zettel)'),
  (19, 'Verkauf: Leergut direkt ins System buchen', '#f97316', E'Erweiterung: Leergut bei der Auslieferung direkt im System erfassen.\n\nMindmap: Verkauf › Ausliefern (grüner Zettel)'),
  (20, 'Verkauf: KI filtert Stauden aus Anfragen und erstellt Angebot', '#f97316', E'Erweiterung: Eingehende Anfragen per KI auswerten, Stauden herausfiltern und daraus automatisch ein Angebot erzeugen.\n\nMindmap: Verkauf › Anfragen (grüner Zettel)'),

  -- Produktionstool ------------------------------------------------
  (21, 'Produktion: Arbeitsfenster', '#eab308', E'Arbeitsoberfläche für die Produktion.\n\nMindmap: Produktionstool'),
  (22, 'Produktion: Neuproduktion digitalisieren', '#eab308', E'Neuproduktionen digital erfassen statt auf Papier.\n\nMindmap: Produktionstool'),
  (23, 'Produktion: Bestands- und Quartiersetiketten drucken', '#eab308', E'Erweiterung: Etikettendruck direkt aus dem Produktionstool. Baut auf den Karten „Etiketten: Quartiersetiketten“ und „Etiketten: Bestandsetiketten“ auf.\n\nMindmap: Produktionstool (grüner Zettel)'),

  -- Buchhaltung ----------------------------------------------------
  (24, 'Buchhaltung: Eingangsrechnungen', '#ef4444', E'Eingangsrechnungen erfassen.\n\nMindmap: Buchhaltung'),
  (25, 'Buchhaltung: Übersicht Eingangsrechnungen', '#ef4444', E'Erweiterung: Übersicht über offene/bezahlte Eingangsrechnungen.\n\nMindmap: Buchhaltung (grüner Zettel)'),
  (26, 'Buchhaltung: Ausgangsrechnungen', '#ef4444', E'Rechnungen aus Aufträgen/Lieferscheinen erzeugen.\n\nMindmap: Buchhaltung'),
  (27, 'Buchhaltung: Übersicht Ausgangsrechnungen', '#ef4444', E'Erweiterung: Übersicht über offene/bezahlte Ausgangsrechnungen.\n\nMindmap: Buchhaltung (grüner Zettel)'),
  (28, 'Buchhaltung: Mahnwesen', '#ef4444', E'Erweiterung: Mahnungen für überfällige Ausgangsrechnungen.\n\nMindmap: Buchhaltung (grüner Zettel)'),
  (29, 'Buchhaltung: Schnittstelle Steuerberater', '#ef4444', E'Datenübergabe an den Steuerberater (StB).\n\nMindmap: Buchhaltung'),
  (30, 'Buchhaltung: Lohn & Gehalt', '#ef4444', E'Lohn- und Gehaltsabrechnung.\n\nMindmap: Buchhaltung'),
  (31, 'Buchhaltung: Banken- und Kreditübersicht', '#ef4444', E'Übersicht über Bankkonten und Kredite.\n\nMindmap: Buchhaltung'),
  (32, 'Buchhaltung: Wirtschaftlicher Betrieb', '#ef4444', E'Auswertung zur Wirtschaftlichkeit des Betriebs.\n\nMindmap: Buchhaltung'),

  -- Zeiterfassung --------------------------------------------------
  (33, 'Zeiterfassung: Tägliche Arbeitszeit aufzeichnen', '#a855f7', E'Tägliche Arbeitszeiten der Mitarbeiter erfassen.\n\nMindmap: Zeiterfassung'),

  -- Statistik ------------------------------------------------------
  (34, 'Statistik: Verkauf Pflanzen', '#ec4899', E'Verkaufsstatistik für Pflanzen.\n\nMindmap: Statistik › Verkauf'),
  (35, 'Statistik: Verkauf Material', '#ec4899', E'Verkaufsstatistik für Material.\n\nMindmap: Statistik › Verkauf'),
  (36, 'Statistik: Umsatz', '#ec4899', E'Umsatzauswertung.\n\nMindmap: Statistik'),

  -- Online ---------------------------------------------------------
  (37, 'Webshop: Datenexport (Ersatz bisheriger Funktion oder neu?)', '#64748b', E'Offene Entscheidung: bisherige Exportfunktion nachbauen oder neu konzipieren?\n\nMindmap: Datenexport in Webshop (grüner Zettel)'),
  (38, 'Webseite: CMS für Webseiteninhalte', '#64748b', E'Inhalte der Webseite über ein CMS pflegen.\n\nMindmap: Webseite')
) as d(pos, title, color, description)
where not exists (
  select 1 from public.tasks t
  join public.projects p on p.id = t.project_id
  where p.name = 'Warenwirtschaft' and t.title = d.title
);

alter table public.tasks enable trigger tasks_notify;

commit;
