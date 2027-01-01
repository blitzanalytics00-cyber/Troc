import 'dart:async';

import 'package:flutter/material.dart';
import 'troc_sound.dart';
import 'troc_mark.dart';
import 'troc_theme.dart';

class TrocDemoScreen extends StatefulWidget {
  const TrocDemoScreen({super.key});
  @override
  State<TrocDemoScreen> createState() => _TrocDemoScreenState();
}

class _TrocDemoScreenState extends State<TrocDemoScreen> {
  int _tab = 0;
  String _searchQuery = '';
  String _selectedCategory = 'Tout';
  bool _soundEnabled = TrocSound.enabled;
  static const _ink = TrocPalette.ink;
  static const _muted = TrocPalette.muted;
  static const _paper = TrocPalette.chalk;
  static const _teal = TrocPalette.forest;
  static const _coral = TrocPalette.oxide;
  static const _gold = TrocPalette.sage;
  static const _line = TrocPalette.line;
  static const _listings = [
    ('Vélo urbain', 'Sport & mobilité', 'Casablanca', 'Cherche un ordinateur', Icons.directions_bike, Color(0xFFE7EBDD), Color(0xFF536D55), 'https://images.unsplash.com/photo-1601840713997-8e58ae8ceca3?auto=format&fit=crop&w=480&q=82'),
    ('Machine à café', 'Maison', 'Rabat', 'Cherche un meuble compact', Icons.coffee, Color(0xFFF2E2D2), Color(0xFF9B6046), 'https://images.unsplash.com/photo-1772442363880-17ad476bdfee?auto=format&fit=crop&w=480&q=82'),
    ('Cours de guitare', 'Services', 'Casablanca', 'Cherche aide photo', Icons.music_note, Color(0xFFE9DFD0), Color(0xFF244B3F), 'https://images.unsplash.com/photo-1659384014880-18af9a1aaaeb?auto=format&fit=crop&w=480&q=82'),
    ('Caftan marocain brodé', 'Mode & tradition', 'Fès', 'Cherche un prêt ou un échange', Icons.checkroom, Color(0xFFF0E5E2), Color(0xFF8B4D45), 'https://images.pexels.com/photos/33846700/pexels-photo-33846700.jpeg?cs=srgb&dl=pexels-abdelilah-hibat-allah-1652683667-33846700.jpg&fm=jpg'),
  ];

  static String _searchKey(String value) => value
      .toLowerCase()
      .replaceAll(RegExp('[àáâãäå]'), 'a')
      .replaceAll(RegExp('[èéêë]'), 'e')
      .replaceAll(RegExp('[ìíîï]'), 'i')
      .replaceAll(RegExp('[òóôõö]'), 'o')
      .replaceAll(RegExp('[ùúûü]'), 'u')
      .replaceAll('ç', 'c')
      .replaceAll('œ', 'oe');

  @override
  Widget build(BuildContext context) {
    
    return Theme(
      data: Theme.of(context).copyWith(
        scaffoldBackgroundColor: _paper,
        appBarTheme: const AppBarTheme(backgroundColor: _paper, foregroundColor: _ink, elevation: 0),
        navigationBarTheme: NavigationBarThemeData(
          backgroundColor: TrocPalette.paper,
          indicatorColor: TrocPalette.stone,
          elevation: 0,
          height: 68,
          labelTextStyle: WidgetStateProperty.resolveWith((states) => TextStyle(
            color: states.contains(WidgetState.selected) ? _teal : _muted,
            fontSize: 10,
            fontWeight: states.contains(WidgetState.selected) ? FontWeight.w800 : FontWeight.w500,
          )),
        ),
      ),
      child: Scaffold(
        appBar: AppBar(
          toolbarHeight: 62,
          leadingWidth: 62,
          leading: IconButton(
            tooltip: 'Retour',
            icon: const Icon(Icons.arrow_back_rounded, size: 21),
            onPressed: () => Navigator.of(context).maybePop(),
          ),
          title: Row(children: [
            const SizedBox(
              width: 31,
              height: 31,
              child: TrocMark(size: 29),
            ),
            const SizedBox(width: 9),
            const Text('TROC', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900, letterSpacing: 1.4, color: _ink)),
            const SizedBox(width: 9),
            Container(width: 4, height: 4, decoration: const BoxDecoration(color: _coral, shape: BoxShape.circle)),
            const SizedBox(width: 7),
            const Text('DÉMO', style: TextStyle(fontSize: 9, letterSpacing: 1.1, fontWeight: FontWeight.w800, color: _muted)),
          ]),
          actions: [
            IconButton(onPressed: () {
              if (_soundEnabled) TrocSound.play(TrocSoundCue.notification);
              _showInfo('Nouvelle notification', 'Une proposition SWAP vient de vous être signalée. Ceci est un exemple sonore de démonstration.');
            }, tooltip: 'Tester le son de notification', icon: const Icon(Icons.notifications_active_outlined, size: 22)),
            IconButton(onPressed: _showSettings, tooltip: 'Réglages', icon: const Icon(Icons.tune_rounded, size: 23)),
            const SizedBox(width: 7),
          ],
        ),
        body: SafeArea(child: Column(children: [
          Expanded(child: AnimatedSwitcher(
            duration: MediaQuery.maybeOf(context)?.disableAnimations == true ? Duration.zero : const Duration(milliseconds: 240),
            switchInCurve: Curves.easeOutCubic,
            switchOutCurve: Curves.easeInCubic,
            child: KeyedSubtree(key: ValueKey(_tab), child: _content()),
          )),
        ])),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _tab,
          onDestinationSelected: (value) {
            if (value == _tab) return;
            setState(() => _tab = value);
            if (_soundEnabled) TrocSound.play(TrocSoundCue.tap);
          },
          destinations: const [
            NavigationDestination(icon: Icon(Icons.grid_view_rounded), selectedIcon: Icon(Icons.grid_view_rounded), label: 'Découvrir'),
            NavigationDestination(icon: Icon(Icons.hub_outlined), selectedIcon: Icon(Icons.hub_rounded), label: 'SWAP'),
            NavigationDestination(icon: Icon(Icons.swap_horiz_rounded), selectedIcon: Icon(Icons.swap_horiz_rounded), label: 'Échanges'),
            NavigationDestination(icon: Icon(Icons.handyman_outlined), selectedIcon: Icon(Icons.handyman_rounded), label: 'Prêts'),
          ],
        ),
      ),
    );
  }

  Widget _content() {
    switch (_tab) {
      case 1: return _swap();
      case 2: return _exchanges();
      case 3: return _loans();
      default: return _discover();
    }
  }

  Widget _page(List<Widget> children) => ListView(
    padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
    children: [
      _demoTag(),
      const SizedBox(height: 18),
      ...children,
    ],
  );

  Widget _demoTag() => Row(children: [
    const Icon(Icons.visibility_outlined, size: 14, color: _muted),
    const SizedBox(width: 6),
    const Text('APERÇU INTERACTIF · DONNÉES FICTIVES', style: TextStyle(fontSize: 9, letterSpacing: 1, color: _muted, fontWeight: FontWeight.w700)),
  ]);

  Widget _discover() {
    final visibleListings = _listings.where((item) {
      final query = _searchKey(_searchQuery.trim());
      final matchesSearch = query.isEmpty ||
          _searchKey(item.$1).contains(query) ||
          _searchKey(item.$2).contains(query) ||
          _searchKey(item.$3).contains(query) ||
          _searchKey(item.$4).contains(query);
      final matchesCategory = switch (_selectedCategory) {
        'Objets' => item.$2 != 'Services' && item.$2 != 'Mode & tradition',
        'Services' => item.$2 == 'Services',
        'Mode' => item.$2 == 'Mode & tradition',
        _ => true,
      };
      return matchesSearch && matchesCategory;
    }).toList();

    return _page([
      const Text('DÉMONSTRATION — données fictives, aucune opération réelle', style: TextStyle(fontSize: 9, color: _muted, fontWeight: FontWeight.w900)),
      const SizedBox(height: 8),
      const Text('Bonjour Leïla', style: TextStyle(fontSize: 13, color: _muted)),
      const Text('Et si vos objets\navaient une autre histoire ?', style: TextStyle(fontSize: 28, height: 1.08, color: _ink, fontWeight: FontWeight.w900, letterSpacing: -.8)),
      const SizedBox(height: 14),
      Container(
        padding: const EdgeInsets.fromLTRB(19, 20, 19, 19),
        decoration: BoxDecoration(
          gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF244B3F), Color(0xFF17372F)]),
          borderRadius: BorderRadius.circular(25),
          border: Border.all(color: Colors.white.withValues(alpha: .12)),
          boxShadow: const [BoxShadow(color: Color(0x24352A24), blurRadius: 22, offset: Offset(0, 10))],
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: .12), borderRadius: BorderRadius.circular(30)),
              child: const Text('L’ÉCHANGE AUTREMENT', style: TextStyle(color: TrocPalette.stone, fontSize: 8, letterSpacing: 1, fontWeight: FontWeight.w900)),
            ),
            const Spacer(),
            const TrocMark(size: 27),
          ]),
          const SizedBox(height: 13),
          const Text('Ce que vous avez\npeut manquer à quelqu’un.', style: TextStyle(color: Colors.white, fontSize: 24, height: 1.08, fontWeight: FontWeight.w900, letterSpacing: -.5)),
          const SizedBox(height: 8),
          Text('Objets, savoir-faire et belles trouvailles se rencontrent près de chez vous.', style: TextStyle(color: Colors.white.withValues(alpha: .82), fontSize: 11, height: 1.45)),
          const SizedBox(height: 14),
          SizedBox(width: double.infinity, child: FilledButton.icon(
            onPressed: () => setState(() => _tab = 1),
            style: FilledButton.styleFrom(backgroundColor: TrocPalette.stone, foregroundColor: _ink, padding: const EdgeInsets.symmetric(vertical: 13)),
            icon: const Icon(Icons.hub_outlined, size: 18),
            label: const Text('Explorer les possibilités SWAP'),
          )),
        ]),
      ),
      const SizedBox(height: 17),
      TextField(
        key: const ValueKey('demo-search-field'),
        onChanged: (value) => setState(() => _searchQuery = value),
        textInputAction: TextInputAction.search,
        decoration: InputDecoration(
          hintText: 'Que souhaitez-vous trouver ?',
          prefixIcon: const Icon(Icons.search_rounded),
          suffixIcon: _searchQuery.isEmpty
              ? const Icon(Icons.tune_rounded)
              : IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => setState(() => _searchQuery = '')),
          filled: true,
          fillColor: TrocPalette.paper,
          contentPadding: const EdgeInsets.symmetric(vertical: 14),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(17), borderSide: const BorderSide(color: _line)),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(17), borderSide: const BorderSide(color: _line)),
        ),
      ),
      const SizedBox(height: 14),
      const Text('Explorer par univers', style: TextStyle(color: _ink, fontSize: 15, fontWeight: FontWeight.w900)),
      const SizedBox(height: 8),
      Wrap(spacing: 7, runSpacing: 7, children: [
        for (final category in ['Tout', 'Objets', 'Services', 'Mode'])
          ChoiceChip(
            label: Text(category),
            selected: _selectedCategory == category,
            onSelected: (_) => setState(() => _selectedCategory = category),
            selectedColor: TrocPalette.forestSoft,
            backgroundColor: TrocPalette.paper,
            side: BorderSide(color: _selectedCategory == category ? TrocPalette.forest : _line),
            labelStyle: TextStyle(color: _selectedCategory == category ? TrocPalette.forest : _muted, fontSize: 11, fontWeight: FontWeight.w800),
          ),
      ]),
      const SizedBox(height: 16),
      Row(children: [
        _demoMetric('248', 'membres'),
        const SizedBox(width: 8),
        _demoMetric('96', 'annonces'),
        const SizedBox(width: 8),
        _demoMetric('37', 'échanges'),
      ]),
      const SizedBox(height: 20),
      Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        const Expanded(child: Text('Annonces à découvrir', style: TextStyle(fontSize: 19, color: _ink, fontWeight: FontWeight.w900))),
        Text('${visibleListings.length} résultat(s)', style: const TextStyle(fontSize: 10, color: _muted, fontWeight: FontWeight.w700)),
      ]),
      const SizedBox(height: 9),
      if (visibleListings.isEmpty)
        Container(
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(color: TrocPalette.paper, borderRadius: BorderRadius.circular(17), border: Border.all(color: _line)),
          child: const Text('Aucune annonce ne correspond à cette recherche.', style: TextStyle(color: _muted, fontSize: 12)),
        )
      else
        ...visibleListings.map((item) => _ListingTile(
          title: item.$1, category: item.$2, city: item.$3, wanted: item.$4,
          icon: item.$5, background: item.$6, foreground: item.$7, imageUrl: item.$8,
          onTap: () {
            if (_soundEnabled) TrocSound.play(TrocSoundCue.tap);
            _showInfo(item.$1, 'Annonce fictive de démonstration. Profil du membre, état du bien et besoin recherché. Vous pouvez ensuite explorer une proposition SWAP.');
          },
          onImageTap: () {
            if (_soundEnabled) TrocSound.play(TrocSoundCue.imageTap);
            _showListingPhoto(item.$1, item.$8);
          },
        )),
      const Text('Les annonces présentées sont des exemples de démonstration.', style: TextStyle(color: _muted, fontSize: 10, height: 1.4)),
      const SizedBox(height: 18),
      const Text('Ils font vivre TROC', style: TextStyle(fontSize: 19, color: _ink, fontWeight: FontWeight.w900)),
      const SizedBox(height: 10),
      ...[
        ('LE', 'Leïla Amrani', 'Casablanca', 'Photographie · couture'),
        ('SA', 'Samira Bennani', 'Casablanca', 'Mobilité · lecture'),
        ('YA', 'Yassine Tazi', 'Marrakech', 'Informatique · musique'),
        ('ME', 'Mehdi Alaoui', 'Rabat', 'Musique · transmission'),
        ('SL', 'Salma Idrissi', 'Fès', 'Artisanat · mode'),
        ('NA', 'Nabil Rami', 'Rabat', 'Maison · cuisine'),
      ].map((p) => Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(11),
        decoration: BoxDecoration(color: TrocPalette.paper, borderRadius: BorderRadius.circular(17), border: Border.all(color: _line), boxShadow: const [BoxShadow(color: Color(0x0C352A24), blurRadius: 12, offset: Offset(0, 4))]),
        child: Row(children: [
          CircleAvatar(radius: 21, backgroundColor: _teal, child: Text(p.$1, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w900))),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(p.$2, style: const TextStyle(color: _ink, fontSize: 12, fontWeight: FontWeight.w900)),
            Text(p.$3 + ' · ' + p.$4, style: const TextStyle(color: _muted, fontSize: 9)),
          ])),
          const Text('PROFIL DÉMO', style: TextStyle(color: _coral, fontSize: 8, fontWeight: FontWeight.w900)),
        ]),
      )),
      const SizedBox(height: 4),
      const Text('Photographies : Unsplash et Pexels (illustrations de démonstration).', style: TextStyle(color: _muted, fontSize: 9, height: 1.35)),
    ]);
  }

  Widget _demoMetric(String value, String label) => Expanded(child: Container(
    padding: const EdgeInsets.symmetric(vertical: 12),
    decoration: BoxDecoration(
      color: TrocPalette.paper,
      borderRadius: BorderRadius.circular(16),
      border: Border.all(color: _line),
      boxShadow: const [BoxShadow(color: Color(0x0D352A24), blurRadius: 14, offset: Offset(0, 5))],
    ),
    child: Column(children: [
      Text(value, style: const TextStyle(color: _teal, fontSize: 18, fontWeight: FontWeight.w900)),
      Text(label, style: const TextStyle(color: _muted, fontSize: 9)),
    ]),
  ));

  Widget _swap() => _page([
    const Text('Le moteur d’échange', style: TextStyle(fontSize: 13, color: _muted)),
    const Text('Découvrir SWAP', style: TextStyle(fontSize: 28, color: _ink, fontWeight: FontWeight.w900, letterSpacing: -.8)),
    const SizedBox(height: 7),
    const Text('Quand deux personnes ne trouvent pas d’accord direct, SWAP peut relier plusieurs besoins dans une même boucle.', style: TextStyle(fontSize: 12, height: 1.5, color: _muted)),
    const Text('Maximum : 4 participants, initiateur compris.', style: TextStyle(fontSize: 10, color: _muted, height: 1.4)),
    const SizedBox(height: 13),
    _SwapOption(
      eyebrow: 'SIMPLE ET DIRECT',
      title: 'Échange à deux',
      description: 'Leïla échange sa machine à coudre contre l’appareil photo de Salma.',
      people: '2 participants',
      accent: _teal,
      icon: Icons.compare_arrows_rounded,
      onTap: () => _showSwapJourney(circular: false),
    ),
    _SwapOption(
      eyebrow: 'BOUCLE CIRCULAIRE',
      title: 'Chaîne à trois',
      description: 'Samira donne son vélo à Yassine, Yassine donne son ordinateur à Mehdi, Mehdi donne sa guitare à Samira.',
      people: '3 participants',
      accent: _coral,
      icon: Icons.hub_outlined,
      onTap: () => _showSwapJourney(circular: true, participantCount: 3),
    ),
    const SizedBox(height: 9),
    Container(
      padding: const EdgeInsets.all(15),
      decoration: BoxDecoration(color: TrocPalette.sand, borderRadius: BorderRadius.circular(19)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('SCÉNARIO SIMULÉ · 4 MEMBRES', style: TextStyle(fontSize: 9, letterSpacing: 1, color: _muted, fontWeight: FontWeight.w900)),
        const SizedBox(height: 12),
        _demoChainRow('LE', 'Leïla', 'Appareil photo', 'reçoit un vélo', _teal),
        _demoChainRow('SA', 'Samira', 'Vélo urbain', 'reçoit un ordinateur', _coral),
        _demoChainRow('YA', 'Yassine', 'Ordinateur', 'reçoit une guitare', _gold),
        _demoChainRow('ME', 'Mehdi', 'Guitare', 'reçoit un appareil photo', TrocPalette.clay),
        const SizedBox(height: 8),
        const Text('Quatre personnes. Quatre besoins satisfaits. Aucun paiement entre membres.', style: TextStyle(color: _ink, fontSize: 10, height: 1.4, fontWeight: FontWeight.w700)),
        const SizedBox(height: 10),
        SizedBox(width: double.infinity, child: FilledButton.icon(
          onPressed: () => _showSwapJourney(circular: true, participantCount: 4),
          style: FilledButton.styleFrom(backgroundColor: _teal),
          icon: const Icon(Icons.play_arrow_rounded),
          label: const Text('Lancer la démonstration complète'),
        )),
      ]),
    ),
    const SizedBox(height: 15),
    _SwapOption(
      eyebrow: 'BOUCLE CIRCULAIRE',
      title: 'Chaîne circulaire · 4 personnes',
      description: 'Leïla, Samira, Yassine et Mehdi : quatre biens et quatre besoins reliés dans une boucle.',
      people: '4 participants maximum',
      accent: _gold,
      icon: Icons.account_tree_outlined,
      onTap: () => _showSwapJourney(circular: true, participantCount: 4),
    ),
    const Text('Les correspondances de cet écran sont simulées pour la présentation et ne sont pas calculées à partir d’annonces réelles.', style: TextStyle(fontSize: 9, color: _muted, height: 1.4)),
  ]);

  Widget _demoChainRow(String initials, String name, String gives, String receives, Color color) => Padding(
    padding: const EdgeInsets.only(bottom: 9),
    child: Row(children: [
      CircleAvatar(radius: 17, backgroundColor: color, child: Text(initials, style: const TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w900))),
      const SizedBox(width: 9),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(name, style: const TextStyle(color: _ink, fontSize: 11, fontWeight: FontWeight.w900)),
        Text('Donne : ' + gives, style: const TextStyle(color: _muted, fontSize: 9)),
      ])),
      const Icon(Icons.arrow_forward_rounded, color: _coral, size: 16),
      const SizedBox(width: 6),
      SizedBox(width: 105, child: Text(receives, style: const TextStyle(color: _teal, fontSize: 9, fontWeight: FontWeight.w800))),
    ]),
  );

  Widget _flowNode(String label, IconData icon, Color color) => Column(children: [
    Container(width: 43, height: 43, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(14)), child: Icon(icon, color: Colors.white, size: 21)),
    const SizedBox(height: 6),
    Text(label, style: const TextStyle(fontSize: 8, color: _muted, fontWeight: FontWeight.w800)),
  ]);

  Widget _exchanges() => _page([
    const Text('Votre activité', style: TextStyle(fontSize: 13, color: _muted)),
    const Text('Un échange, de A à Z', style: TextStyle(fontSize: 27, color: _ink, fontWeight: FontWeight.w900, letterSpacing: -.8)),
    const SizedBox(height: 7),
    const Text('Suivez l’exemple de Leïla, Samira, Yassine et Mehdi. Chaque étape implique les quatre membres.', style: TextStyle(fontSize: 11, color: _muted, height: 1.45)),
    const SizedBox(height: 15),
    const _ActivityCard(title: '1 · Proposition SWAP créée', detail: '4 membres · 4 annonces · 4 besoins reliés', status: 'Proposition', progress: .25, color: _gold, icon: Icons.auto_awesome),
    const _ActivityCard(title: '2 · Accords individuels', detail: 'Chacun examine la boucle et accepte les mêmes conditions.', status: 'À valider', progress: .5, color: _coral, icon: Icons.how_to_reg_outlined),
    const _ActivityCard(title: '3 · Préparation collective', detail: 'Les quatre membres confirment leur disponibilité.', status: 'À préparer', progress: .75, color: _teal, icon: Icons.groups_outlined),
    const _ActivityCard(title: '4 · Remise et réception', detail: 'Chaque membre confirme le bien reçu.', status: 'Confirmation', progress: 1, color: _teal, icon: Icons.task_alt_outlined),
    const SizedBox(height: 8),
    SizedBox(width: double.infinity, child: FilledButton.icon(
      onPressed: () => _showSwapJourney(circular: true, participantCount: 4),
      style: FilledButton.styleFrom(backgroundColor: _teal),
      icon: const Icon(Icons.play_arrow_rounded),
      label: const Text('Parcourir les quatre étapes'),
    )),
    const SizedBox(height: 13),
    _infoPanel('Des règles claires', 'Une chaîne n’est validée qu’après le consentement de tous. Une modification impose de nouveaux accords. Les remises et réceptions sont confirmées individuellement.'),
    const SizedBox(height: 10),
    _infoPanel('Frais de l’opération', 'Le principe envisagé est un paiement individuel après acceptation. Les montants et les règles en cas d’annulation restent à finaliser.'),
  ]);

  Widget _loans() => _page([
    const Text('Prêter autrement', style: TextStyle(fontSize: 13, color: _muted)),
    const SizedBox(height: 3),
    const Text('Les prêts entre membres', style: TextStyle(fontSize: 26, color: _ink, fontWeight: FontWeight.w900, letterSpacing: -.8)),
    const SizedBox(height: 8),
    const Text('Le prêt est distinct du troc. Les deux formes restent possibles.', style: TextStyle(fontSize: 12, color: _muted, height: 1.45)),
    const SizedBox(height: 17),
    _LoanCard(title: 'Prêt contre service', detail: 'Un outil prêté en échange d’un service convenu entre les membres.', icon: Icons.handshake_outlined, color: _coral),
    _LoanCard(title: 'Prêt gratuit', detail: 'Mettre temporairement un objet à disposition, sans contrepartie.', icon: Icons.volunteer_activism_outlined, color: _teal),
    const SizedBox(height: 8),
    _infoPanel('À retenir', 'Les conditions, la durée et la restitution sont convenues entre les membres.'),
  ]);

  Widget _infoPanel(String title, String body) => Container(
    padding: const EdgeInsets.all(15),
    decoration: BoxDecoration(color: TrocPalette.stone, borderRadius: BorderRadius.circular(15)),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(title, style: const TextStyle(fontSize: 12, color: _ink, fontWeight: FontWeight.w800)),
      const SizedBox(height: 5),
      Text(body, style: const TextStyle(fontSize: 11, color: _muted, height: 1.45)),
    ]),
  );

  Future<void> _showSwapJourney({required bool circular, int participantCount = 4}) async {
    final steps = circular
      ? [
          ('Proposition collective', 'SWAP assemble une chaîne de $participantCount personnes. Chaque bien, le besoin correspondant et le destinataire sont présentés avant toute décision.', Icons.hub_outlined),
          ('Accord individuel', 'Les $participantCount membres examinent la même proposition. Un seul refus ou une modification empêche la validation collective.', Icons.how_to_reg_outlined),
          ('Préparation coordonnée', 'Chaque membre confirme que son bien est prêt. Aucun bien ne doit être remis avant ces confirmations.', Icons.groups_outlined),
          ('Remise des biens', 'Chaque membre remet le bien au destinataire prévu, selon l’ordre de la chaîne. La remise ne suffit pas à elle seule à clôturer l’échange.', Icons.inventory_2_outlined),
          ('Confirmation finale', 'Chaque participant confirme individuellement la réception du bien attendu. L’échange n’est terminé que lorsque tous ont confirmé ; en cas de confirmation manquante ou de litige, il reste en attente.', Icons.task_alt_outlined),
        ]
      : [
          ('Votre proposition', 'Vous comparez votre annonce avec celle de l’autre membre. Les biens, leur état et les conditions sont précisés.', Icons.compare_arrows_rounded),
          ('Accord des deux membres', 'Chacun accepte explicitement les mêmes conditions. Une modification impose un nouvel accord.', Icons.how_to_reg_outlined),
          ('Préparation du rendez-vous', 'Les deux membres confirment leur disponibilité et la préparation des biens.', Icons.event_available_outlined),
          ('Remise des biens', 'Les deux membres remettent les biens convenus. La remise physique ne clôture pas automatiquement l’échange.', Icons.inventory_2_outlined),
          ('Confirmation finale', 'Chaque membre confirme individuellement la réception du bien attendu. L’échange n’est terminé que lorsque les deux ont confirmé ; en cas de confirmation manquante ou de litige, il reste en attente.', Icons.task_alt_outlined),
        ];
    var step = 0;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => Dialog(
          backgroundColor: TrocPalette.paper,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
          child: Padding(padding: const EdgeInsets.all(21), child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(circular ? 'SWAP CIRCULAIRE' : 'SWAP DIRECT', style: const TextStyle(color: _coral, fontSize: 9, letterSpacing: 1.3, fontWeight: FontWeight.w900))),
              IconButton(onPressed: () => Navigator.pop(dialogContext), icon: const Icon(Icons.close_rounded, color: _muted)),
            ]),
            Text(circular ? '$participantCount participants' : '2 participants', style: const TextStyle(color: _ink, fontSize: 21, fontWeight: FontWeight.w900)),
            const SizedBox(height: 10),
            if (circular) Container(
              width: double.infinity,
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(color: TrocPalette.stone, borderRadius: BorderRadius.circular(12)),
              child: Text(participantCount == 3
                ? 'Samira remet son vélo à Yassine. Yassine remet son ordinateur à Mehdi. Mehdi remet sa guitare à Samira.'
                : 'Leïla remet son appareil photo à Samira. Samira remet son vélo à Yassine. Yassine remet son ordinateur à Mehdi. Mehdi remet sa guitare à Leïla.',
                style: const TextStyle(color: _ink, fontSize: 10, height: 1.45)),
            ) else Container(
              width: double.infinity,
              padding: const EdgeInsets.all(11),
              decoration: BoxDecoration(color: TrocPalette.stone, borderRadius: BorderRadius.circular(12)),
              child: const Text('Leïla : machine à coudre → Salma. Salma : appareil photo → Leïla. Les deux membres donnent leur accord.',
                style: TextStyle(color: _ink, fontSize: 10, height: 1.45)),
            ),
            const SizedBox(height: 14),
            Row(children: List.generate(steps.length, (index) => Expanded(child: Container(height: 4, margin: EdgeInsets.only(right: index == steps.length - 1 ? 0 : 5), decoration: BoxDecoration(color: index <= step ? _teal : _line, borderRadius: BorderRadius.circular(5)))))),
            const SizedBox(height: 21),
            AnimatedSwitcher(duration: MediaQuery.maybeOf(context)?.disableAnimations == true ? Duration.zero : const Duration(milliseconds: 260), child: Container(key: ValueKey('swap-step-icon-$step'), width: 54, height: 54, decoration: BoxDecoration(color: TrocPalette.stone, borderRadius: BorderRadius.circular(16)), child: Icon(steps[step].$3, color: _teal, size: 27))),
            const SizedBox(height: 16),
            Text('ÉTAPE ${step + 1} / ${steps.length}', style: const TextStyle(color: _coral, fontSize: 9, letterSpacing: 1.2, fontWeight: FontWeight.w900)),
            const SizedBox(height: 6),
            Text(steps[step].$1, style: const TextStyle(color: _ink, fontSize: 18, fontWeight: FontWeight.w900)),
            const SizedBox(height: 8),
            Text(steps[step].$2, style: const TextStyle(color: _muted, fontSize: 12, height: 1.5)),
            const SizedBox(height: 17),
            Container(padding: const EdgeInsets.all(11), decoration: BoxDecoration(color: _paper, borderRadius: BorderRadius.circular(11)), child: const Text('Démonstration hors ligne : aucun bien n’est réservé et aucune opération réelle n’est déclenchée.', style: TextStyle(color: _muted, fontSize: 10, height: 1.4))),
            const SizedBox(height: 16),
            Row(children: [
              if (step > 0) Expanded(child: OutlinedButton(onPressed: () {
                  setDialogState(() => step--);
                  if (_soundEnabled) TrocSound.play(TrocSoundCue.tap);
                }, child: const Text('Retour'))),
              if (step > 0) const SizedBox(width: 8),
              Expanded(flex: 2, child: FilledButton(
                onPressed: () {
                  if (step < steps.length - 1) {
                    setDialogState(() => step++);
                    if (_soundEnabled) {
                      TrocSound.play(step == 1 ? TrocSoundCue.accept : TrocSoundCue.tap);
                    }
                  } else {
                    if (_soundEnabled) TrocSound.play(TrocSoundCue.complete);
                    Navigator.pop(dialogContext);
                    _showInfo('Parcours terminé', 'Vous avez parcouru les cinq étapes du SWAP. Dans la version connectée, chaque accord et chaque confirmation seront enregistrés individuellement.');
                  }
                },
                style: FilledButton.styleFrom(backgroundColor: _teal, foregroundColor: Colors.white),
                child: Text(step == steps.length - 1 ? 'Terminer' : 'Continuer'),
              )),
            ]),
          ]))),
        ),
      ),
    );
  }

  Future<void> _showSettings() async {
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          backgroundColor: TrocPalette.paper,
          title: const Text('Réglages de TROC', style: TextStyle(color: _ink, fontWeight: FontWeight.w900)),
          content: SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _soundEnabled,
            activeThumbColor: _teal,
            title: const Text('Sons de navigation', style: TextStyle(color: _ink, fontWeight: FontWeight.w700)),
            subtitle: const Text('Sons originaux et discrets pour les interactions TROC.', style: TextStyle(color: _muted, fontSize: 11)),
            onChanged: (enabled) {
              setState(() => _soundEnabled = enabled);
              setDialogState(() {});
              unawaited(TrocSound.updateEnabled(enabled));
              if (enabled) TrocSound.play(TrocSoundCue.accept);
            },
          ),
          actions: [
            TextButton.icon(
              onPressed: _soundEnabled ? () => TrocSound.play(TrocSoundCue.notification) : null,
              icon: const Icon(Icons.volume_up_outlined, size: 17),
              label: const Text('Écouter un aperçu'),
            ),
            TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Fermer')),
          ],
        ),
      ),
    );
  }


  void _showListingPhoto(String title, String imageUrl) {
    showDialog<void>(
      context: context,
      builder: (dialogContext) => Dialog(
        backgroundColor: TrocPalette.paper,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        clipBehavior: Clip.antiAlias,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(17),
              child: SizedBox(
                height: 250,
                width: double.infinity,
                child: Stack(fit: StackFit.expand, children: [
                  Image.network(
                    imageUrl,
                    fit: BoxFit.cover,
                    errorBuilder: (context, error, stackTrace) => Container(
                      color: TrocPalette.sand,
                      alignment: Alignment.center,
                      child: const Icon(Icons.inventory_2_outlined, color: TrocPalette.forest, size: 52),
                    ),
                  ),
                  const _TrocPhotoSheen(),
                  IgnorePointer(child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [Colors.transparent, TrocPalette.ink.withValues(alpha: .28)],
                      ),
                    ),
                  )),
                  Positioned(
                    left: 13,
                    bottom: 13,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(color: TrocPalette.paper.withValues(alpha: .94), borderRadius: BorderRadius.circular(20)),
                      child: const Text('OBJET À DÉCOUVRIR', style: TextStyle(color: TrocPalette.forest, fontSize: 9, letterSpacing: .8, fontWeight: FontWeight.w900)),
                    ),
                  ),
                ]),
              ),
            ),
            const SizedBox(height: 16),
            Text(title, style: const TextStyle(color: TrocPalette.ink, fontSize: 21, fontWeight: FontWeight.w900)),
            const SizedBox(height: 5),
            const Text('Un objet, une histoire, une nouvelle possibilité.', style: TextStyle(color: TrocPalette.muted, fontSize: 12, height: 1.4)),
            const SizedBox(height: 14),
            SizedBox(width: double.infinity, child: FilledButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('Fermer'),
            )),
          ]),
        ),
      ),
    );
  }

  void _showInfo(String title, String message) {
    showDialog<void>(context: context, builder: (context) => AlertDialog(
      backgroundColor: TrocPalette.paper,
      title: Text(title, style: const TextStyle(color: _ink, fontWeight: FontWeight.w900)),
      content: Text(message, style: const TextStyle(color: _muted, height: 1.45)),
      actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Fermer', style: TextStyle(color: _coral)))],
    ));
  }
}

class _CategoryPill extends StatelessWidget {
  const _CategoryPill({required this.label, this.selected = false});
  final String label;
  final bool selected;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
    decoration: BoxDecoration(color: selected ? TrocPalette.ink : TrocPalette.stone, borderRadius: BorderRadius.circular(20)),
    child: Text(label, style: TextStyle(color: selected ? Colors.white : TrocPalette.muted, fontSize: 10, fontWeight: FontWeight.w700)),
  );
}

class _ListingTile extends StatelessWidget {
  const _ListingTile({required this.title, required this.category, required this.city, required this.wanted, required this.icon, required this.background, required this.foreground, required this.imageUrl, required this.onTap, required this.onImageTap});
  final String title, category, city, wanted, imageUrl;
  final IconData icon;
  final Color background, foreground;
  final VoidCallback onTap, onImageTap;
  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(17),
    child: Container(
      margin: const EdgeInsets.only(bottom: 11),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: TrocPalette.paper,
        borderRadius: BorderRadius.circular(17),
        border: Border.all(color: TrocPalette.line),
        boxShadow: [
          BoxShadow(
            color: TrocPalette.ink.withValues(alpha: .055),
            blurRadius: 18,
            offset: const Offset(0, 7),
          ),
        ],
      ),
      child: Row(children: [
        GestureDetector(
          onTap: onImageTap,
          child: Container(
          width: 83,
          height: 83,
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.circular(13),
            boxShadow: [
              BoxShadow(
                color: TrocPalette.forest.withValues(alpha: .12),
                blurRadius: 13,
                spreadRadius: 1,
              ),
            ],
          ),
          child: ClipRRect(
            key: ValueKey('listing-photo-$title'),
            borderRadius: BorderRadius.circular(13),
            child: Stack(fit: StackFit.expand, children: [
              Image.network(
                imageUrl,
                fit: BoxFit.cover,
                frameBuilder: (context, child, frame, wasSynchronouslyLoaded) =>
                  wasSynchronouslyLoaded ? child : AnimatedOpacity(
                    opacity: frame == null ? 0 : 1,
                    duration: const Duration(milliseconds: 260),
                    child: child,
                  ),
                errorBuilder: (context, error, stackTrace) => Container(
                  color: background,
                  alignment: Alignment.center,
                  child: Icon(icon, color: foreground, size: 35),
                ),
              ),
              IgnorePointer(child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [
                      Colors.white.withValues(alpha: .12),
                      Colors.transparent,
                      TrocPalette.ink.withValues(alpha: .08),
                    ],
                    stops: const [0, .42, 1],
                  ),
                ),
              )),
              const _TrocPhotoSheen(),
            ]),
          ),
        ),
        ),
        const SizedBox(width: 13),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(category.toUpperCase(), style: const TextStyle(color: TrocPalette.muted, fontSize: 8, letterSpacing: .8, fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text(title, style: const TextStyle(color: TrocPalette.ink, fontSize: 14, fontWeight: FontWeight.w900)),
          const SizedBox(height: 4),
          Row(children: [const Icon(Icons.location_on_outlined, size: 11, color: TrocPalette.muted), const SizedBox(width: 2), Text(city, style: const TextStyle(color: TrocPalette.muted, fontSize: 9))]),
          const SizedBox(height: 6),
          Text(wanted, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: TrocPalette.oxide, fontSize: 10, fontWeight: FontWeight.w700)),
        ])),
        const Icon(Icons.chevron_right_rounded, color: TrocPalette.muted, size: 20),
      ]),
    ),
  );
}


class _TrocPhotoSheen extends StatefulWidget {
  const _TrocPhotoSheen();

  @override
  State<_TrocPhotoSheen> createState() => _TrocPhotoSheenState();
}

class _TrocPhotoSheenState extends State<_TrocPhotoSheen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  )..forward();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.maybeOf(context)?.disableAnimations == true) {
      return const SizedBox.expand();
    }
    return Positioned.fill(
      child: IgnorePointer(
        child: AnimatedBuilder(
          animation: _controller,
          builder: (context, child) => Align(
            alignment: Alignment(-1.35 + _controller.value * 2.7, 0),
            child: child,
          ),
          child: Transform.rotate(
            angle: -.32,
            child: Container(
              width: 22,
              height: 100,
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [
                    Colors.white.withValues(alpha: 0),
                    Colors.white.withValues(alpha: .25),
                    Colors.white.withValues(alpha: 0),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SwapOption extends StatelessWidget {
  const _SwapOption({required this.eyebrow, required this.title, required this.description, required this.people, required this.accent, required this.icon, required this.onTap});
  final String eyebrow, title, description, people;
  final Color accent;
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(16),
    child: Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(15),
      decoration: BoxDecoration(color: TrocPalette.paper, borderRadius: BorderRadius.circular(16), border: Border.all(color: TrocPalette.line)),
      child: Row(children: [
        Container(width: 44, height: 44, decoration: BoxDecoration(color: accent.withValues(alpha: .11), borderRadius: BorderRadius.circular(13)), child: Icon(icon, color: accent, size: 22)),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(eyebrow, style: TextStyle(color: accent, fontSize: 8, letterSpacing: .9, fontWeight: FontWeight.w900)),
          const SizedBox(height: 3),
          Text(title, style: const TextStyle(color: TrocPalette.ink, fontSize: 14, fontWeight: FontWeight.w900)),
          const SizedBox(height: 3),
          Text(description, style: const TextStyle(color: TrocPalette.muted, fontSize: 10, height: 1.35)),
          const SizedBox(height: 5),
          Text(people, style: const TextStyle(color: TrocPalette.muted, fontSize: 9, fontWeight: FontWeight.w700)),
          const SizedBox(height: 7),
          const Text('Parcourir les étapes', style: TextStyle(color: TrocPalette.oxide, fontSize: 10, fontWeight: FontWeight.w800)),
        ])),
        const Icon(Icons.arrow_forward_ios_rounded, color: TrocPalette.muted, size: 14),
      ]),
    ),
  );
}

class _ActivityCard extends StatelessWidget {
  const _ActivityCard({required this.title, required this.detail, required this.status, required this.progress, required this.color, required this.icon});
  final String title, detail, status;
  final double progress;
  final Color color;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: 10),
    padding: const EdgeInsets.all(15),
    decoration: BoxDecoration(color: TrocPalette.paper, borderRadius: BorderRadius.circular(16), border: Border.all(color: TrocPalette.line)),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Container(width: 37, height: 37, decoration: BoxDecoration(color: color.withValues(alpha: .12), borderRadius: BorderRadius.circular(11)), child: Icon(icon, color: color, size: 19)),
        const SizedBox(width: 10),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(color: TrocPalette.ink, fontSize: 12, fontWeight: FontWeight.w900)),
          const SizedBox(height: 3),
          Text(detail, style: const TextStyle(color: TrocPalette.muted, fontSize: 10)),
        ])),
        Text(status, style: TextStyle(color: color, fontSize: 9, fontWeight: FontWeight.w800)),
      ]),
      const SizedBox(height: 13),
      ClipRRect(borderRadius: BorderRadius.circular(8), child: LinearProgressIndicator(value: progress, minHeight: 4, backgroundColor: TrocPalette.stone, color: color)),
    ]),
  );
}

class _LoanCard extends StatelessWidget {
  const _LoanCard({required this.title, required this.detail, required this.icon, required this.color});
  final String title, detail;
  final IconData icon;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: 11),
    padding: const EdgeInsets.all(17),
    decoration: BoxDecoration(color: TrocPalette.paper, borderRadius: BorderRadius.circular(17), border: Border.all(color: TrocPalette.line)),
    child: Row(children: [
      Container(width: 46, height: 46, decoration: BoxDecoration(color: color.withValues(alpha: .11), borderRadius: BorderRadius.circular(14)), child: Icon(icon, color: color, size: 23)),
      const SizedBox(width: 13),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: const TextStyle(color: TrocPalette.ink, fontSize: 14, fontWeight: FontWeight.w900)),
        const SizedBox(height: 4),
        Text(detail, style: const TextStyle(color: TrocPalette.muted, fontSize: 11, height: 1.4)),
      ])),
    ]),
  );
}

class _FlowLine extends StatelessWidget {
  const _FlowLine();
  @override
  Widget build(BuildContext context) => Container(height: 1.5, margin: const EdgeInsets.only(bottom: 19), color: TrocPalette.stone);
}
