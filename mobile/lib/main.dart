import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'src/api_client.dart';
import 'src/demo_screen.dart';
import 'src/troc_theme.dart';
import 'src/troc_sound.dart';
import 'src/troc_mark.dart';

Map<String, dynamic>? _findListingById(List<Map<String, dynamic>> items, String? id) {
  for (final item in items) { if (item['id']?.toString() == id) return item; }
  return null;
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await TrocSound.initialize();
  runApp(const TrocApp());
}

class TrocApp extends StatelessWidget {
  const TrocApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'TROC', debugShowCheckedModeBanner: false,
    theme: TrocTheme.light,
    home: const ApiSetupScreen(requireConfiguredApi: bool.fromEnvironment('dart.vm.product')),
  );
}

class ApiSetupScreen extends StatefulWidget {
  const ApiSetupScreen({super.key, this.requireConfiguredApi = false});
  final bool requireConfiguredApi;
  @override
  State<ApiSetupScreen> createState() => _ApiSetupScreenState();
}

class _ApiSetupScreenState extends State<ApiSetupScreen> {
  static const _configuredApiUrl = String.fromEnvironment('TROC_API_URL');
  final _url = TextEditingController(text: _configuredApiUrl);
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _confirmPassword = TextEditingController();
  bool _busy = false;
  bool _creatingAccount = false;
  String? _error;

  Future<void> _login() async {
    final configuredUrl = _configuredApiUrl.trim();
    final selectedUrl = configuredUrl.isNotEmpty ? configuredUrl : (widget.requireConfiguredApi ? '' : _url.text.trim());
    final uri = Uri.tryParse(selectedUrl);
    if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) {
      setState(() => _error = 'Indiquez l’adresse HTTPS de l’API TROC.'); return;
    }
    if (_creatingAccount && _password.text != _confirmPassword.text) {
      setState(() => _error = 'Les deux mots de passe ne correspondent pas.'); return;
    }
    if (_creatingAccount && _password.text.length < 12) {
      setState(() => _error = 'Le mot de passe doit contenir au moins 12 caractères.'); return;
    }
    setState(() { _busy = true; _error = null; });
    final api = TrocApiClient(baseUrl: uri.toString());
    try {
      if (_creatingAccount) {
        await api.register(_email.text.trim(), _password.text);
      }
      final user = await api.login(_email.text.trim(), _password.text);
      if (!mounted) return;
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => HomeScreen(api: api, email: user['email'] as String? ?? _email.text, userId: user['id']?.toString() ?? '')));
    } on TrocApiException catch (e) {
      final message = switch (e.message) {
        'INVALID_EMAIL' => 'Adresse e-mail invalide.',
        'PASSWORD_POLICY' => 'Le mot de passe doit contenir 12 caractères minimum, avec majuscule, minuscule et chiffre.',
        'ACCOUNT_EXISTS' => 'Un compte existe déjà avec cette adresse e-mail.',
        _ => e.statusCode == 401 ? 'Identifiants incorrects.' : 'Connexion impossible (${e.message}).',
      };
      setState(() => _error = message);
      await api.dispose();
    } catch (_) {
      setState(() => _error = 'Serveur inaccessible. Vérifiez l’adresse et votre connexion.');
      await api.dispose();
    } finally { if (mounted) setState(() => _busy = false); }
  }

  @override
  void dispose() { _url.dispose(); _email.dispose(); _password.dispose(); _confirmPassword.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    if (widget.requireConfiguredApi && _configuredApiUrl.trim().isEmpty) {
      return Scaffold(
        backgroundColor: TrocPalette.chalk,
        body: SafeArea(child: Center(child: Padding(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Container(width: 66, height: 66, decoration: BoxDecoration(color: TrocPalette.forestSoft, borderRadius: BorderRadius.circular(21)), child: const TrocMark(size: 36)),
              const SizedBox(height: 18),
              const Text('TROC', style: TextStyle(color: TrocPalette.ink, fontSize: 27, fontWeight: FontWeight.w900, letterSpacing: 1.2)),
              const SizedBox(height: 22),
              const Text('Configuration du serveur indisponible', textAlign: TextAlign.center, style: TextStyle(color: TrocPalette.ink, fontSize: 19, fontWeight: FontWeight.w800)),
              const SizedBox(height: 9),
              const Text('L’adresse officielle du serveur TROC n’est pas encore intégrée à cette version. Vous pouvez découvrir l’expérience en mode démonstration.', textAlign: TextAlign.center, style: TextStyle(color: TrocPalette.muted, fontSize: 13, height: 1.5)),
              const SizedBox(height: 22),
              SizedBox(width: double.infinity, child: FilledButton.icon(
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const TrocDemoScreen())),
                style: FilledButton.styleFrom(backgroundColor: TrocPalette.ink, padding: const EdgeInsets.symmetric(vertical: 15), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                icon: const Icon(Icons.explore_outlined),
                label: const Text('Découvrir la démonstration', style: TextStyle(fontWeight: FontWeight.w800)),
              )),
            ]),
          ),
        ))),
      );
    }
    return Scaffold(
      backgroundColor: TrocPalette.chalk,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(22, 24, 22, 30),
              children: [
                Row(children: [
                  Container(
                    width: 46,
                    height: 46,
                    decoration: BoxDecoration(color: TrocPalette.forestSoft, borderRadius: BorderRadius.circular(15)),
                    child: const TrocMark(size: 27),
                  ),
                  const SizedBox(width: 12),
                  const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('TROC', style: TextStyle(color: TrocPalette.ink, fontSize: 22, fontWeight: FontWeight.w900, letterSpacing: 1.1)),
                    Text('LE TROC, EN MIEUX', style: TextStyle(color: TrocPalette.muted, fontSize: 9, letterSpacing: 1.5, fontWeight: FontWeight.w800)),
                  ]),
                ]),
                const SizedBox(height: 26),
                Container(
                  padding: const EdgeInsets.fromLTRB(22, 25, 22, 23),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(25),
                    color: TrocPalette.ink,
                  ),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(color: Colors.white.withValues(alpha: .12), borderRadius: BorderRadius.circular(30)),
                      child: const Text('DONNER  ·  RECEVOIR  ·  PARTAGER', style: TextStyle(color: TrocPalette.stone, fontSize: 9, letterSpacing: 1, fontWeight: FontWeight.w800)),
                    ),
                    const SizedBox(height: 18),
                    const Text('Et si ce que vous avez\nétait exactement ce\nqu’il manque à quelqu’un ?', style: TextStyle(color: Colors.white, fontSize: 26, height: 1.13, fontWeight: FontWeight.w800, letterSpacing: -.7)),
                    const SizedBox(height: 11),
                    Text('Découvrez une nouvelle façon d’échanger, fondée sur les besoins de chacun.', style: TextStyle(color: Colors.white.withValues(alpha: .78), fontSize: 13, height: 1.45)),
                    const SizedBox(height: 21),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const TrocDemoScreen())),
                        style: FilledButton.styleFrom(backgroundColor: TrocPalette.stone, foregroundColor: TrocPalette.ink, elevation: 0, padding: const EdgeInsets.symmetric(vertical: 15), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                        icon: const Icon(Icons.explore_outlined, size: 19),
                        label: const Text('Découvrir la démonstration', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
                      ),
                    ),
                  ]),
                ),
                const SizedBox(height: 24),
                Row(children: [
                  const Expanded(child: Divider(color: TrocPalette.line)),
                  Padding(padding: const EdgeInsets.symmetric(horizontal: 12), child: Text('ESPACE MEMBRE', style: Theme.of(context).textTheme.labelSmall?.copyWith(color: TrocPalette.muted, letterSpacing: 1.2, fontWeight: FontWeight.w800))),
                  const Expanded(child: Divider(color: TrocPalette.line)),
                ]),
                const SizedBox(height: 15),
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(color: TrocPalette.paper, borderRadius: BorderRadius.circular(20), border: Border.all(color: TrocPalette.line)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(_creatingAccount ? 'Créer votre compte' : 'Déjà membre ?', style: const TextStyle(color: TrocPalette.ink, fontSize: 18, fontWeight: FontWeight.w800)),
                    const SizedBox(height: 5),
                    const Text('Connectez-vous pour retrouver vos annonces et vos échanges.', style: TextStyle(color: TrocPalette.muted, fontSize: 12, height: 1.4)),
                    const SizedBox(height: 15),
                    if (_configuredApiUrl.trim().isEmpty && !widget.requireConfiguredApi)
                      Material(
                        color: Colors.transparent,
                        child: ExpansionTile(
                        tilePadding: EdgeInsets.zero,
                        childrenPadding: const EdgeInsets.only(bottom: 10),
                        title: const Text('Configuration technique', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: TrocPalette.muted)),
                        subtitle: const Text('Réservée à la version de développement', style: TextStyle(fontSize: 10, color: TrocPalette.muted)),
                        children: [
                          TextField(controller: _url, keyboardType: TextInputType.url, decoration: const InputDecoration(labelText: 'Adresse HTTPS de l’API TROC', prefixIcon: Icon(Icons.link_rounded))),
                        ],
                      ),
                      ),
                    if (_configuredApiUrl.trim().isNotEmpty)
                      const Padding(padding: EdgeInsets.only(bottom: 12), child: Row(children: [Icon(Icons.verified_user_outlined, color: TrocPalette.ink, size: 18), SizedBox(width: 8), Expanded(child: Text('Serveur TROC sécurisé', style: TextStyle(color: TrocPalette.ink, fontSize: 12, fontWeight: FontWeight.w700)))])),
                    TextField(controller: _email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Adresse e-mail', prefixIcon: Icon(Icons.mail_outline_rounded))),
                    const SizedBox(height: 11),
                    TextField(controller: _password, obscureText: true, decoration: InputDecoration(labelText: 'Mot de passe', prefixIcon: const Icon(Icons.lock_outline_rounded), helperText: _creatingAccount ? '12 caractères minimum, majuscule, minuscule et chiffre' : null)),
                    if (_creatingAccount) ...[
                      const SizedBox(height: 11),
                      TextField(controller: _confirmPassword, obscureText: true, decoration: const InputDecoration(labelText: 'Confirmer le mot de passe', prefixIcon: Icon(Icons.lock_reset_rounded))),
                    ],
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error, fontSize: 12)),
                    ],
                    const SizedBox(height: 15),
                    SizedBox(width: double.infinity, child: FilledButton(
                      onPressed: _busy ? null : _login,
                      style: FilledButton.styleFrom(backgroundColor: TrocPalette.ink, padding: const EdgeInsets.symmetric(vertical: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(13))),
                      child: Text(_busy ? 'Veuillez patienter…' : _creatingAccount ? 'Créer mon compte' : 'Se connecter'),
                    )),
                    Center(child: TextButton(
                      onPressed: _busy ? null : () => setState(() { _creatingAccount = !_creatingAccount; _error = null; }),
                      child: Text(_creatingAccount ? 'J’ai déjà un compte' : 'Créer un compte', style: const TextStyle(color: TrocPalette.ink, fontWeight: FontWeight.w700)),
                    )),
                  ]),
                ),
                const SizedBox(height: 14),
                const Center(child: Text('TROC  ·  ÉCHANGEZ AUTREMENT', style: TextStyle(color: TrocPalette.muted, fontSize: 9, letterSpacing: 1.2, fontWeight: FontWeight.w700))),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.api, required this.email, required this.userId});
  final TrocApiClient api;
  final String email;
  final String userId;
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _space = 0;
  int _tab = 0;
  bool _soundEnabled = TrocSound.enabled;
  Future<List<dynamic>>? _exchanges;
  Future<List<dynamic>>? _listings;
  Future<List<Map<String, dynamic>>>? _favorites;
  Set<String> _favoriteIds = <String>{};
  Future<List<dynamic>>? _myListings;
  Future<List<dynamic>>? _loans;
  Future<List<dynamic>>? _freeLoans;
  Future<List<dynamic>>? _donations;
  Future<List<Map<String, dynamic>>>? _notifications;
  Future<List<Map<String, dynamic>>>? _savedSearches;
  Future<Map<String, dynamic>>? _swapMatches;
  int _unreadNotifications = 0;
  bool _notificationsInitialized = false;
  bool _notificationsLoading = false;
  Timer? _notificationTimer;
  final _city = TextEditingController();
  final _category = TextEditingController();
  String _listingModeFilter = '';

  @override
  void initState() {
    super.initState();
    _exchanges = widget.api.myExchanges();
    _myListings = widget.api.myListings();
    _loadFavorites(rebuild: false);
    _loans = widget.api.myLoans();
    _freeLoans = widget.api.myFreeLoans();
    _donations = widget.api.myDonations();
    _loadNotifications();
    _loadSavedSearches(rebuild: false);
    _notificationTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted && !_notificationsLoading) _loadNotifications();
    });
    _loadListings();
    _loadSwapMatches();
  }

  void _loadSwapMatches() {
    setState(() { _swapMatches = widget.api.swapMatches(limit: 30, maxChainSize: 4); });
  }

  Widget _swapMatchResults() => FutureBuilder<Map<String, dynamic>>(
    future: _swapMatches,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
      if (snapshot.hasError) return Card(child: ListTile(leading: const Icon(Icons.cloud_off), title: const Text('Suggestions indisponibles'), subtitle: const Text('Actualisez pour relancer la recherche.')));
      final data = snapshot.data ?? <String, dynamic>{};
      final direct = data['directMatches'] is List ? (data['directMatches'] as List).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
      final chains = data['circularChains'] is List ? (data['circularChains'] as List).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
      final all = [...direct, ...chains];
      final hidden = data['hiddenFeedbackListings'] is List ? (data['hiddenFeedbackListings'] as List).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
      final semantic = data['semanticStatus'] == 'ACTIVE';
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (hidden.isNotEmpty) Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Annonces masquées par vous', style: TextStyle(fontWeight: FontWeight.bold)),
          const Text('Elles ne sont plus proposées dans vos suggestions.'),
          ...hidden.map((item) => ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(item['title']?.toString() ?? 'Annonce masquée'),
            trailing: TextButton(onPressed: () async {
              try {
                await widget.api.deleteSwapFeedback(item['id'].toString());
                _loadSwapMatches();
              } catch (_) {
                if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible de réafficher cette annonce.')));
              }
            }, child: const Text('Réafficher')),
          )),
        ]))),
        Card(child: ListTile(leading: Icon(semantic ? Icons.auto_awesome : Icons.tune), title: Text(semantic ? 'Classement IA activé' : 'Suggestions de correspondances'), subtitle: Text(semantic ? 'Les annonces sont classées avec une comparaison sémantique.' : 'Recherche classique. Le classement IA sera activé lorsque le fournisseur sera configuré.'), trailing: IconButton(tooltip: 'Actualiser', onPressed: _loadSwapMatches, icon: const Icon(Icons.refresh)))),
        Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text('${all.length} suggestion(s) · ${data['listingPoolSize'] ?? 0} annonces examinées', style: Theme.of(context).textTheme.bodySmall)),
        if (all.isEmpty) const Card(child: ListTile(leading: Icon(Icons.search_off), title: Text('Aucune correspondance pour le moment'), subtitle: Text('Publiez des annonces précises et décrivez clairement ce que vous recherchez.'))),
        ...all.map((match) {
          final isChain = match['type'] == 'CIRCULAR';
          final ids = match['listings'] is List ? (match['listings'] as List).length : 0;
          final score = match['score'] ?? 0;
          final reasons = match['reasons'] is List ? (match['reasons'] as List).map((e) => e.toString()).take(3).join(' · ') : '';
          return Card(child: ListTile(
            onTap: () => _showSwapMatchDetails(match),
            leading: CircleAvatar(child: Icon(isChain ? Icons.hub_outlined : Icons.swap_horiz)),
            title: Text(isChain ? 'Chaîne circulaire · ${match['participantIds'] is List ? (match['participantIds'] as List).length : ids} personnes' : 'Échange direct'),
            subtitle: Text('$ids annonces liées · Compatibilité $score/100\n${reasons.isEmpty ? 'Correspondance à examiner' : reasons}\nTouchez pour voir les annonces et agir. Accord de chaque participant obligatoire.'),
            isThreeLine: true,
            trailing: const Icon(Icons.chevron_right),
          ));
        }),
      ]);
    },
  );

  Future<void> _saveSwapFeedback(Map<String, dynamic> listing, String feedback) async {
    final id = listing['id']?.toString();
    if (id == null || id.isEmpty) return;
    try {
      await widget.api.setSwapFeedback(id, feedback);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Votre préférence a été enregistrée.')));
      Navigator.of(context).maybePop();
      _loadSwapMatches();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible d’enregistrer votre préférence.')));
    }
  }

  Future<void> _showSwapMatchDetails(Map<String, dynamic> match) async {
    final isChain = match['type'] == 'CIRCULAR';
    final details = match['listingDetails'] is List
        ? (match['listingDetails'] as List).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList()
        : <Map<String, dynamic>>[];
    Map<String, dynamic>? otherListing;
    for (final item in details) {
      if (item['ownerUserId']?.toString() != widget.userId) { otherListing = item; break; }
    }
    await showDialog<void>(context: context, builder: (dialogContext) => AlertDialog(
      title: Text(isChain ? 'Détail de la chaîne SWAP' : 'Détail du SWAP direct'),
      content: SizedBox(width: 480, child: SingleChildScrollView(child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Compatibilité : ${match['score'] ?? 0}/100', style: Theme.of(context).textTheme.titleMedium),
          if (match['semanticScore'] != null) Text('Score sémantique : ${match['semanticScore']}'),
          const SizedBox(height: 12),
          const Text('Annonces concernées', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 6),
          if (details.isEmpty) const Text('Les détails des annonces ne sont pas disponibles. Actualisez les suggestions.'),
          ...details.map((item) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.inventory_2_outlined),
              title: Text(item['title']?.toString() ?? 'Annonce'),
              subtitle: Text([item['category'], item['city']].where((value) => value != null && value.toString().isNotEmpty).join(' · ')),
            ),
            if (item['ownerUserId']?.toString() != widget.userId) ...[
              if (item['memberFeedback'] != null) Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Row(children: [
                  Expanded(child: Text(item['memberFeedback'] == 'INTERESTED' ? 'Votre choix : intéressé' : item['memberFeedback'] == 'NOT_INTERESTED' ? 'Votre choix : pas intéressé' : 'Annonce masquée pour vous', style: Theme.of(context).textTheme.bodySmall)),
                  TextButton(onPressed: () async {
                    try {
                      await widget.api.deleteSwapFeedback(item['id'].toString());
                      if (!mounted) return;
                      Navigator.of(context).maybePop();
                      _loadSwapMatches();
                    } catch (_) {
                      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible d’annuler votre préférence.')));
                    }
                  }, child: const Text('Annuler mon choix')),
                ]),
              ),
              Wrap(spacing: 6, children: [
                TextButton.icon(onPressed: () => _saveSwapFeedback(item, 'INTERESTED'), icon: const Icon(Icons.thumb_up_alt_outlined), label: const Text('Intéressé')),
                TextButton.icon(onPressed: () => _saveSwapFeedback(item, 'NOT_INTERESTED'), icon: const Icon(Icons.thumb_down_alt_outlined), label: const Text('Pas intéressé')),
                TextButton.icon(onPressed: () => _saveSwapFeedback(item, 'HIDE_LISTING'), icon: const Icon(Icons.visibility_off_outlined), label: const Text('Masquer')),
              ]),
            ],
          ])),
          if (match['reasons'] is List) ...[
            const SizedBox(height: 8),
            const Text('Pourquoi cette correspondance ?', style: TextStyle(fontWeight: FontWeight.bold)),
            ...((match['reasons'] as List).take(5)).map((reason) => Padding(padding: const EdgeInsets.only(top: 4), child: Text('• $reason'))),
          ],
          const SizedBox(height: 8),
          const Text('Cette suggestion n’est pas une réservation. Chaque membre doit accepter la proposition avant tout échange physique. Aucun argent ni jeton ne circule dans TROC.'),
        ],
      ))),
      actions: [
        TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Fermer')),
        if (!isChain && otherListing != null)
          FilledButton.icon(onPressed: () {
            Navigator.pop(dialogContext);
            _proposeDirectExchange(otherListing!);
          }, icon: const Icon(Icons.swap_horiz), label: const Text('Proposer ce SWAP')),
        if (isChain)
          FilledButton.icon(onPressed: () {
            final count = (match['participantIds'] is List ? (match['participantIds'] as List).length : details.length).clamp(3, 4).toInt();
            Navigator.pop(dialogContext);
            final ownSuggestions = details.where((item) => item['ownerUserId']?.toString() == widget.userId).map((item) => item['id']?.toString() ?? '').where((id) => id.isNotEmpty).toList();
            final ownSuggested = ownSuggestions.isEmpty ? null : ownSuggestions.first;
            final externalSuggested = details.where((item) => item['ownerUserId']?.toString() != widget.userId).map((item) => item['id']?.toString() ?? '').where((id) => id.isNotEmpty).toList();
            _proposeCircularExchange(count, suggestedOwnListingId: ownSuggested, suggestedExternalListingIds: externalSuggested);
          }, icon: const Icon(Icons.hub_outlined), label: const Text('Configurer cette chaîne')),
      ],
    ));
  }

  Future<void> _loadNotifications() async {
    if (_notificationsLoading) return;
    _notificationsLoading = true;
    final future = widget.api.notifications();
    if (mounted) setState(() { _notifications = future; });
    try {
      final values = await future;
      final count = await widget.api.unreadNotificationCount();
      if (mounted) {
        final hasNewUnread = _notificationsInitialized && count > _unreadNotifications;
        setState(() { _notifications = Future.value(values); _unreadNotifications = count; _notificationsInitialized = true; });
        if (hasNewUnread && _soundEnabled) TrocSound.play(TrocSoundCue.notification);
      }
    } catch (_) {
      if (mounted) setState(() { _notifications = Future.error(Exception('NOTIFICATIONS_UNAVAILABLE')); });
    } finally {
      _notificationsLoading = false;
    }
  }

  Future<void> _markNotificationRead(String id) async {
    try {
      await widget.api.markNotificationRead(id);
      await _loadNotifications();
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Impossible de marquer la notification : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Notifications temporairement indisponibles.')));
    }
  }

  Future<void> _markAllNotificationsRead() async {
    try {
      await widget.api.markAllNotificationsRead();
      await _loadNotifications();
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible de tout marquer comme lu.')));
    }
  }

  String _notificationLabel(Map<String, dynamic> item) {
    final event = (item['payload'] is Map ? (item['payload']['event'] ?? item['eventType']) : item['eventType'])?.toString() ?? 'MISE_A_JOUR';
    if (event == 'SAVED_SEARCH_MATCH') {
      final title = item['payload'] is Map ? item['payload']['listingTitle']?.toString() : null;
      return title == null || title.isEmpty ? 'Une nouvelle annonce correspond à une recherche sauvegardée.' : 'Nouvelle annonce correspondant à votre recherche : $title';
    }
    const labels = {
      'LISTING_HANDED_OVER': 'Un participant a déclaré la remise d’un bien.',
      'LISTING_RECEIVED': 'La réception d’un bien a été confirmée.',
      'LISTING_TRANSFER_DISPUTED': 'Un participant a contesté la remise d’un bien.',
      'EXCHANGE_DISPUTE_RESOLVED': 'Le litige de l’échange a été examiné par TROC.',
      'DONATION_REQUESTED': 'Vous avez une nouvelle demande de don.',
      'DONATION_ACCEPTED': 'Votre demande de don a été acceptée.',
      'DONATION_REJECTED': 'Votre demande de don a été refusée.',
      'DONATION_HANDED_OVER': 'La remise du don a été déclarée.',
      'DONATION_RECEIVED': 'La réception du don a été confirmée.',
      'DONATION_DISPUTED': 'Un litige de don a été signalé.',
      'DONATION_DISPUTE_RESOLVED': 'Le litige de don a été examiné par TROC.',
      'LOAN_REQUESTED': 'Nouvelle demande de prêt contre service.',
      'LOAN_DISPUTED': 'Un litige de prêt a été signalé.',
    };
    return labels[event] ?? 'Mise à jour de votre activité TROC.';
  }

  Widget _notificationResults() => FutureBuilder<List<Map<String, dynamic>>>(
    future: _notifications,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
      if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Notifications indisponibles'), subtitle: Text('Tirez vers le bas pour réessayer.'));
      final items = snapshot.data ?? [];
      if (items.isEmpty) return const ListTile(leading: Icon(Icons.notifications_none), title: Text('Aucune notification'), subtitle: Text('Les mises à jour de vos échanges, dons et prêts apparaîtront ici.'));
      return Column(children: items.map((item) {
        final id = item['id']?.toString() ?? '';
        final read = item['readAt'] != null;
        return Card(child: ListTile(leading: Icon(read ? Icons.notifications_none : Icons.notifications_active, color: read ? null : Theme.of(context).colorScheme.primary), title: Text(_notificationLabel(item)), subtitle: Text(item['createdAt']?.toString() ?? ''), trailing: read ? const Icon(Icons.done, size: 18) : TextButton(onPressed: id.isEmpty ? null : () => _markNotificationRead(id), child: const Text('Lu'))));
      }).toList());
    },
  );

  void _loadSavedSearches({bool rebuild = true}) {
    final future = widget.api.savedSearches();
    if (rebuild && mounted) { setState(() => _savedSearches = future); } else { _savedSearches = future; }
  }

  Future<void> _saveCurrentSearch() async {
    final defaultName = _city.text.trim().isNotEmpty ? 'À ' + _city.text.trim() : (_category.text.trim().isNotEmpty ? _category.text.trim() : 'Ma recherche');
    final nameController = TextEditingController(text: defaultName);
    final name = await showDialog<String>(context: context, builder: (dialogContext) => AlertDialog(
      title: const Text('Enregistrer cette recherche'),
      content: TextField(controller: nameController, autofocus: true, maxLength: 80, decoration: const InputDecoration(labelText: 'Nom de la recherche')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Annuler')),
        FilledButton(onPressed: () => Navigator.pop(dialogContext, nameController.text.trim()), child: const Text('Enregistrer')),
      ],
    ));
    nameController.dispose();
    if (name == null) return;
    try {
      await widget.api.createSavedSearch(name: name, city: _city.text, category: _category.text, listingMode: _listingModeFilter);
      _loadSavedSearches();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Recherche enregistrée. Vous serez alerté des nouvelles annonces correspondantes.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message == 'INVALID_SAVED_SEARCH' ? 'Ajoutez au moins un critère de recherche.' : 'Impossible d’enregistrer cette recherche.')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Recherches sauvegardées indisponibles.')));
    }
  }

  Widget _savedSearchResults() => FutureBuilder<List<Map<String, dynamic>>>(
    future: _savedSearches,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(16), child: CircularProgressIndicator()));
      if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Recherches sauvegardées indisponibles'));
      final items = snapshot.data ?? [];
      if (items.isEmpty) return const ListTile(leading: Icon(Icons.search), title: Text('Aucune recherche sauvegardée'), subtitle: Text('Enregistrez une recherche depuis Découvrir pour recevoir des alertes.'));
      return Column(children: items.map((item) {
        final id = item['id']?.toString() ?? '';
        final active = item['isActive'] == true;
        final criteria = [item['city'], item['category'], item['listingType'], item['listingMode']].where((value) => value != null && value.toString().isNotEmpty).join(' · ');
        return Card(child: ListTile(
          leading: const Icon(Icons.notifications_active_outlined),
          title: Text(item['name']?.toString() ?? 'Recherche'),
          subtitle: Text(criteria),
          trailing: Row(mainAxisSize: MainAxisSize.min, children: [
            Switch(value: active, onChanged: id.isEmpty ? null : (value) async {
              try { await widget.api.setSavedSearchActive(id, value); _loadSavedSearches(); }
              catch (_) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible de modifier cette alerte.'))); }
            }),
            IconButton(tooltip: 'Supprimer la recherche', onPressed: id.isEmpty ? null : () async {
              try { await widget.api.deleteSavedSearch(id); _loadSavedSearches(); }
              catch (_) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible de supprimer cette recherche.'))); }
            }, icon: const Icon(Icons.delete_outline)),
          ]),
        ));
      }).toList());
    },
  );

  void _loadFavorites({bool rebuild = true}) {
    final future = widget.api.myFavorites();
    if (rebuild && mounted) { setState(() => _favorites = future); } else { _favorites = future; }
    future.then((items) {
      if (!mounted) return;
      setState(() => _favoriteIds = items.map((item) => item['id']?.toString() ?? '').where((id) => id.isNotEmpty).toSet());
    }, onError: (_) {});
  }

  Future<void> _toggleFavorite(Map<String, dynamic> listing) async {
    final id = listing['id']?.toString() ?? '';
    if (id.isEmpty) return;
    final wasSaved = _favoriteIds.contains(id);
    try {
      if (wasSaved) { await widget.api.removeFavorite(id); } else { await widget.api.addFavorite(id); }
      if (!mounted) return;
      setState(() {
        if (wasSaved) { _favoriteIds.remove(id); } else { _favoriteIds.add(id); }
        _favorites = widget.api.myFavorites();
      });
      if (_soundEnabled) TrocSound.play(TrocSoundCue.tap);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(wasSaved ? 'Annonce retirée de vos favoris.' : 'Annonce ajoutée à vos favoris.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Modification des favoris impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Favoris indisponibles. Vérifiez votre connexion.')));
    }
  }

  Future<void> _showFavorites() async {
    _loadFavorites();
    await showModalBottomSheet<void>(
      context: context, isScrollControlled: true, showDragHandle: true,
      builder: (sheetContext) => SafeArea(child: Padding(
        padding: const EdgeInsets.fromLTRB(18, 8, 18, 18),
        child: SizedBox(height: MediaQuery.of(sheetContext).size.height * .72, child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Mes favoris', style: Theme.of(sheetContext).textTheme.titleLarge),
            const SizedBox(height: 12),
            Expanded(child: FutureBuilder<List<Map<String, dynamic>>>(
              future: _favorites,
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
                if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Favoris indisponibles'), subtitle: Text('Réessayez dans un instant.'));
                final items = snapshot.data ?? [];
                if (items.isEmpty) return const Center(child: Text('Vos annonces enregistrées apparaîtront ici.'));
                return ListView.separated(
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final item = items[index];
                    return ListTile(
                      leading: const Icon(Icons.bookmark_outline),
                      title: Text(item['title']?.toString() ?? 'Annonce'),
                      subtitle: Text('${item['category'] ?? ''} · ${item['city'] ?? ''}'),
                      trailing: IconButton(tooltip: 'Retirer des favoris', onPressed: () => _toggleFavorite(item), icon: const Icon(Icons.favorite)),
                      onTap: () { Navigator.pop(sheetContext); _showListing(item); },
                    );
                  },
                );
              },
            )),
          ],
        )),
      )),
    );
  }

  void _loadListings() {
    setState(() {
      _listings = widget.api.searchListings(
        city: _city.text,
        category: _category.text,
        listingMode: _listingModeFilter.isEmpty ? null : _listingModeFilter,
      );
    });
  }

  Future<void> _refresh() async {
    if (_space == 1) {
      _loadFavorites();
      await _favorites;
    } else if (_tab == 0) {
      setState(() => _listings = widget.api.searchListings(city: _city.text, category: _category.text, listingMode: _listingModeFilter.isEmpty ? null : _listingModeFilter));
      await _listings;
    } else if (_tab == 1) {
      setState(() => _exchanges = widget.api.myExchanges());
      await _exchanges;
    } else if (_tab == 2) {
      setState(() => _myListings = widget.api.myListings());
      await _myListings;
    } else if (_tab == 3) {
      setState(() => _loans = widget.api.myLoans());
      await _loans;
    } else if (_tab == 4) {
      setState(() => _freeLoans = widget.api.myFreeLoans());
      await _freeLoans;
    } else if (_tab == 5) {
      setState(() => _donations = widget.api.myDonations());
      await _donations;
    } else if (_tab == 6) {
      await _loadNotifications();
    } else if (_tab == 7) {
      _loadSwapMatches();
      await _swapMatches;
    }
  }

  @override
  void dispose() {
    _notificationTimer?.cancel();
    _city.dispose();
    _category.dispose();
    super.dispose();
  }

  Future<void> _proposeDirectExchange(Map targetListing) async {
    final targetId = targetListing['id']?.toString();
    final ownerId = targetListing['ownerUserId']?.toString();
    if (targetId == null || ownerId == null || ownerId.isEmpty || widget.userId.isEmpty || ownerId == widget.userId) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Cette annonce ne permet pas une proposition directe.')));
      return;
    }
    List<Map<String, dynamic>> mine;
    try { mine = (await widget.api.myListings()).where((x) => x is Map && x['status'] == 'PUBLISHED' && x['ownerUserId']?.toString() == widget.userId).map((x) => Map<String, dynamic>.from(x as Map)).toList(); }
    catch (_) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible de charger vos annonces.'))); return; }
    if (!mounted) return;
    if (mine.isEmpty) { ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Publiez d’abord une annonce disponible pour proposer un échange.'))); return; }
    String? selectedId = mine.first['id']?.toString();
    final notes = TextEditingController(text: 'Nous conviendrons directement d’un rendez-vous dans un lieu public et sûr. Chaque participant apportera son produit. Aucune livraison n’est imposée par TROC.');
    bool busy = false;
    await showDialog<void>(context: context, builder: (dialogContext) => StatefulBuilder(builder: (context, setDialogState) => AlertDialog(
      title: const Text('Proposer un échange'),
      content: SizedBox(width: 440, child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Vous proposez : ${targetListing['title'] ?? 'cette annonce'}'),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(value: selectedId, isExpanded: true, decoration: const InputDecoration(labelText: 'Votre annonce en contrepartie'), items: mine.map((item) => DropdownMenuItem(value: item['id']?.toString(), child: Text(item['title']?.toString() ?? 'Annonce', overflow: TextOverflow.ellipsis))).toList(), onChanged: busy ? null : (v) => setDialogState(() => selectedId = v)),
        const SizedBox(height: 12),
        TextField(controller: notes, maxLines: 4, maxLength: 1000, decoration: const InputDecoration(labelText: 'Conditions et organisation', helperText: 'Ne partagez pas votre adresse personnelle.')),
        const SizedBox(height: 8),
        const Text('La rencontre et la remise des produits sont organisées directement entre les participants. Privilégiez un lieu public et sûr. TROC ne fournit pas de service de livraison.'),
      ]))),
      actions: [
        TextButton(onPressed: busy ? null : () => Navigator.pop(dialogContext), child: const Text('Annuler')),
        FilledButton(onPressed: busy || selectedId == null ? null : () async {
          setDialogState(() => busy = true);
          try {
            await widget.api.createExchange(participantIds: [widget.userId, ownerId], listings: [
              {'listingId': targetId, 'offeredByUserId': ownerId},
              {'listingId': selectedId!, 'offeredByUserId': widget.userId},
            ], terms: notes.text);
            if (dialogContext.mounted) Navigator.pop(dialogContext);
            if (mounted) { setState(() => _exchanges = widget.api.myExchanges()); ScaffoldMessenger.of(this.context).showSnackBar(const SnackBar(content: Text('Proposition envoyée. L’autre participant devra donner son accord.'))); }
          } on TrocApiException catch (e) {
            if (dialogContext.mounted) { setDialogState(() => busy = false); ScaffoldMessenger.of(dialogContext).showSnackBar(SnackBar(content: Text('Proposition refusée : ${e.message}'))); }
          } catch (_) { if (dialogContext.mounted) { setDialogState(() => busy = false); ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.'))); } }
        }, child: Text(busy ? 'Envoi…' : 'Envoyer la proposition')),
      ],
    )));
    notes.dispose();
  }

  Future<void> _chooseCircularExchangeSize() async {
    int participantCount = 3;
    await showDialog<void>(context: context, builder: (dialogContext) => StatefulBuilder(builder: (context, setDialogState) => AlertDialog(
      title: const Text('Créer un échange circulaire'),
      content: DropdownButtonFormField<int>(
        value: participantCount,
        decoration: const InputDecoration(labelText: 'Nombre de participants'),
        items: List.generate(2, (index) => index + 3).map((count) => DropdownMenuItem(value: count, child: Text('$count participants'))).toList(),
        onChanged: (value) => setDialogState(() => participantCount = value ?? 3),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Annuler')),
        FilledButton(onPressed: () { Navigator.pop(dialogContext); _proposeCircularExchange(participantCount); }, child: const Text('Continuer')),
      ],
    )));
  }

  Future<void> _proposeCircularExchange(int participantCount, {String? suggestedOwnListingId, List<String> suggestedExternalListingIds = const []}) async {
    if (participantCount < 3 || participantCount > 4) return;
    List<Map<String, dynamic>> mine;
    List<Map<String, dynamic>> candidates;
    try {
      final mineResult = await widget.api.myListings();
      mine = mineResult.whereType<Map>().map((x) => Map<String, dynamic>.from(x)).where((x) => x['status'] == 'PUBLISHED' && x['ownerUserId']?.toString() == widget.userId && (x['listingMode']?.toString() ?? 'EXCHANGE') == 'EXCHANGE').toList();
      final allCandidates = <dynamic>[];
      for (var offset = 0; offset < 500; offset += 50) {
        final page = await widget.api.searchListings(listingMode: 'EXCHANGE', limit: 50, offset: offset);
        allCandidates.addAll(page);
        if (page.length < 50) break;
      }
      candidates = allCandidates.whereType<Map>().map((x) => Map<String, dynamic>.from(x)).where((x) => x['status'] == 'PUBLISHED' && (x['ownerUserId']?.toString() ?? '').isNotEmpty && x['ownerUserId']?.toString() != widget.userId && (x['listingMode']?.toString() ?? 'EXCHANGE') == 'EXCHANGE').toList();
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Chargement impossible : ${e.message}')));
      return;
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible de charger les annonces.')));
      return;
    }
    if (!mounted) return;
    final uniqueListings = <String, Map<String, dynamic>>{};
    for (final item in candidates) {
      final id = item['id']?.toString() ?? '';
      if (id.isNotEmpty) uniqueListings.putIfAbsent(id, () => item);
    }
    candidates = uniqueListings.values.toList();
    final firstByOwner = <String, Map<String, dynamic>>{};
    for (final item in candidates) {
      final owner = item['ownerUserId']?.toString() ?? '';
      if (owner.isNotEmpty) firstByOwner.putIfAbsent(owner, () => item);
    }
    if (mine.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Publiez d’abord une annonce disponible.')));
      return;
    }
    if (firstByOwner.length < participantCount - 1) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Il faut ${participantCount - 1} autres membres distincts avec une annonce publiée.')));
      return;
    }

    String? ownId = mine.any((item) => item['id']?.toString() == suggestedOwnListingId) ? suggestedOwnListingId : mine.first['id']?.toString();
    final ownerListings = firstByOwner.values.toList();
    final selections = List<String?>.generate(participantCount - 1, (index) {
      if (index < suggestedExternalListingIds.length) {
        final suggested = candidates.where((item) => item['id']?.toString() == suggestedExternalListingIds[index]).toList();
        if (suggested.isNotEmpty) return suggested.first['id']?.toString();
      }
      return ownerListings[index]['id']?.toString();
    });
    final hasCompleteSuggestedChain = suggestedExternalListingIds.length == participantCount - 1 && suggestedExternalListingIds.every((id) => candidates.any((item) => item['id']?.toString() == id));
    final notes = TextEditingController(text: 'Chaque participant apporte le bien annoncé. Les remises sont organisées directement entre les membres. Aucun argent, crédit ou jeton ne transite par TROC.');
    bool busy = false;
    await showDialog<void>(context: context, builder: (dialogContext) => StatefulBuilder(builder: (context, setDialogState) {
      final selectedItems = selections.map((id) => _findListingById(candidates, id)).toList();
      final selectedOwners = selectedItems.map((item) => item?['ownerUserId']?.toString()).toList();
      return AlertDialog(
        title: Text('Échange circulaire à $participantCount'),
        content: SizedBox(width: 520, child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(hasCompleteSuggestedChain ? 'SWAP a préselectionné les annonces de cette chaîne. Vérifiez-les ou modifiez-les avant de proposer l’échange.' : 'Choisissez une annonce pour chacun des $participantCount participants. Chaque annonce externe doit appartenir à un membre différent.'),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(value: ownId, isExpanded: true, decoration: const InputDecoration(labelText: 'Votre annonce'), items: mine.map((x) => DropdownMenuItem(value: x['id']?.toString(), child: Text(x['title']?.toString() ?? 'Annonce', overflow: TextOverflow.ellipsis))).toList(), onChanged: busy ? null : (v) => setDialogState(() => ownId = v)),
          const SizedBox(height: 8),
          for (var index = 0; index < participantCount - 1; index++) ...[
            Builder(builder: (context) {
              final excludedOwners = <String>{for (var j = 0; j < selections.length; j++) if (j != index && selectedOwners[j] != null) selectedOwners[j]!};
              final options = candidates.where((item) => !excludedOwners.contains(item['ownerUserId']?.toString())).toList();
              final currentId = options.any((item) => item['id']?.toString() == selections[index]) ? selections[index] : null;
              return Padding(padding: const EdgeInsets.only(bottom: 8), child: DropdownButtonFormField<String>(
                value: currentId,
                isExpanded: true,
                decoration: InputDecoration(labelText: 'Annonce du participant ${index + 2}'),
                items: options.map((item) => DropdownMenuItem(value: item['id']?.toString(), child: Text('${item['title'] ?? 'Annonce'} — ${item['city'] ?? 'Ville inconnue'}', overflow: TextOverflow.ellipsis))).toList(),
                onChanged: busy ? null : (value) => setDialogState(() { selections[index] = value; for (var j = index + 1; j < selections.length; j++) { selections[j] = null; } }),
              ));
            }),
          ],
          const SizedBox(height: 4),
          TextField(controller: notes, maxLines: 3, maxLength: 1000, decoration: const InputDecoration(labelText: 'Conditions facultatives', helperText: 'Aucun paiement ni crédit ne transite par TROC.')),
          const SizedBox(height: 6),
          const Text('Tous les participants devront accepter explicitement. La proposition ne vaut pas confirmation de remise physique.'),
        ]))),
        actions: [
          TextButton(onPressed: busy ? null : () => Navigator.pop(dialogContext), child: const Text('Annuler')),
          FilledButton(onPressed: busy || ownId == null || selections.any((id) => id == null) ? null : () async {
            final chosen = selections.map((id) => _findListingById(candidates, id)).toList();
            final owners = chosen.map((item) => item?['ownerUserId']?.toString() ?? '').toList();
            final listingIds = chosen.map((item) => item?['id']?.toString() ?? '').toList();
            final own = _findListingById(mine, ownId);
            if (own == null || owners.any((owner) => owner.isEmpty) || owners.toSet().length != participantCount - 1 || listingIds.toSet().length != participantCount - 1) return;
            setDialogState(() => busy = true);
            try {
              await widget.api.createExchange(
                participantIds: [widget.userId, ...owners],
                listings: [
                  {'listingId': ownId!, 'offeredByUserId': widget.userId},
                  for (var index = 0; index < chosen.length; index++)
                    {'listingId': listingIds[index], 'offeredByUserId': owners[index]},
                ],
                terms: notes.text,
              );
              if (dialogContext.mounted) Navigator.pop(dialogContext);
              if (mounted) { setState(() => _exchanges = widget.api.myExchanges()); ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content: Text('Proposition circulaire à $participantCount envoyée.'))); }
            } on TrocApiException catch (e) {
              if (dialogContext.mounted) { setDialogState(() => busy = false); ScaffoldMessenger.of(dialogContext).showSnackBar(SnackBar(content: Text('Proposition impossible : ${e.message}'))); }
            } catch (_) {
              if (dialogContext.mounted) { setDialogState(() => busy = false); ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.'))); }
            }
          }, child: Text(busy ? 'Envoi…' : 'Envoyer la proposition')),
        ],
      );
    }));
    notes.dispose();
  }

  void _showListing(Map value) {
    showModalBottomSheet<void>(context: context, isScrollControlled: true, showDragHandle: true, builder: (context) {
      final title = value['title']?.toString() ?? 'Annonce';
      final description = value['description']?.toString() ?? '';
      final modeLabel = switch (value['listingMode']?.toString() ?? 'EXCHANGE') { 'DONATION' => 'DON GRATUIT', 'LOAN_FOR_SERVICE' => 'PRÊT CONTRE SERVICE', 'LOAN_FREE' => 'PRÊT GRATUIT', _ => 'ÉCHANGE' };
      final meta = [modeLabel, value['listingType'], value['category'], value['city']].where((v) => v != null && v.toString().isNotEmpty).join(' · ');
      final amount = value['estimatedValue'];
      return SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(20, 8, 20, 28), child: ListView(shrinkWrap: true, children: [
        if (value['id'] != null) FutureBuilder<List<Map<String, dynamic>>>(
          future: widget.api.publicListingPhotos(value['id'].toString()),
          builder: (context, snapshot) {
            if (snapshot.connectionState == ConnectionState.waiting) return const SizedBox(height: 176, child: Center(child: CircularProgressIndicator()));
            final photos = snapshot.data ?? const <Map<String, dynamic>>[];
            if (photos.isEmpty) return const SizedBox.shrink();
            return SizedBox(height: 208, child: ListView.separated(
              scrollDirection: Axis.horizontal, itemCount: photos.length,
              separatorBuilder: (_, __) => const SizedBox(width: 10),
              itemBuilder: (context, index) {
                final photoId = photos[index]['id']?.toString() ?? '';
                if (photoId.isEmpty) return const SizedBox.shrink();
                final photoUrl = Uri.parse(widget.api.baseUrl).resolve('/api/v1/listing-photos/${Uri.encodeComponent(photoId)}');
                return ClipRRect(borderRadius: BorderRadius.circular(14), child: Image.network(photoUrl.toString(), width: 260, height: 208, fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => Container(width: 260, height: 208, color: Theme.of(context).colorScheme.surfaceContainerHighest, child: const Icon(Icons.broken_image_outlined))));
              },
            ));
          },
        ),
        Text(title, style: Theme.of(context).textTheme.headlineSmall),
        if (meta.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(meta, style: Theme.of(context).textTheme.labelLarge)),
        if (amount != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Valeur indicative : $amount ${value['currency'] ?? 'MAD'}')),
        const Divider(height: 28), Text(description),
        if ((value['listingMode']?.toString() ?? 'EXCHANGE') == 'EXCHANGE' && (value['wantedTitle']?.toString().isNotEmpty ?? false)) Padding(padding: const EdgeInsets.only(top: 12), child: Text('Recherche : ${value['wantedTitle']}', style: const TextStyle(fontWeight: FontWeight.w600))),
        if ((value['listingMode']?.toString() ?? 'EXCHANGE') == 'EXCHANGE' && (value['wantedDescription']?.toString().isNotEmpty ?? false)) Padding(padding: const EdgeInsets.only(top: 4), child: Text(value['wantedDescription'].toString())),
        if ((value['listingMode']?.toString() ?? 'EXCHANGE') == 'LOAN_FOR_SERVICE' && (value['loanServiceDescription']?.toString().isNotEmpty ?? false)) Padding(padding: const EdgeInsets.only(top: 12), child: Text('Service attendu : ${value['loanServiceDescription']}')),
        if ((value['listingMode']?.toString() ?? '') == 'LOAN_FREE') const Padding(padding: EdgeInsets.only(top: 12), child: Text('Prêt gratuit : aucun service, argent ou échange n’est demandé. Seul le retour du même bien est attendu.')),
        if ((value['listingMode']?.toString() ?? 'EXCHANGE') == 'DONATION') const Padding(padding: EdgeInsets.only(top: 12), child: Text('Don gratuit : aucune contrepartie ne peut être demandée au bénéficiaire.')),
        if ((value['listingMode']?.toString() ?? 'EXCHANGE') == 'LOAN_FOR_SERVICE') const Padding(padding: EdgeInsets.only(top: 12), child: Text('Le prêt est temporaire et le service convenu constitue sa contrepartie.')), 
        const SizedBox(height: 20), const Text('Les valeurs affichées sont indicatives. Les conditions d’un éventuel échange devront être négociées et acceptées explicitement par les participants.'),
        const SizedBox(height: 16), if ((value['listingMode']?.toString() ?? 'EXCHANGE') == 'EXCHANGE' && value['ownerUserId']?.toString() != widget.userId && value['status'] == 'PUBLISHED') FilledButton.icon(onPressed: () { Navigator.pop(context); _proposeDirectExchange(value); }, icon: const Icon(Icons.swap_horiz), label: const Text('Proposer un échange')),
        if ((value['listingMode']?.toString() ?? '') == 'DONATION' && value['ownerUserId']?.toString() != widget.userId && value['status'] == 'PUBLISHED') FilledButton.icon(onPressed: () { Navigator.pop(context); _requestDonation(value); }, icon: const Icon(Icons.volunteer_activism_outlined), label: const Text('Demander ce don')),
        if ((value['listingMode']?.toString() ?? '') == 'LOAN_FREE' && value['ownerUserId']?.toString() != widget.userId && value['status'] == 'PUBLISHED') FilledButton.icon(onPressed: () { Navigator.pop(context); _requestFreeLoan(value); }, icon: const Icon(Icons.inventory_outlined), label: const Text('Demander le prêt gratuit')),
        if ((value['listingMode']?.toString() ?? '') == 'LOAN_FOR_SERVICE' && value['ownerUserId']?.toString() != widget.userId && value['status'] == 'PUBLISHED') FilledButton.icon(onPressed: () { Navigator.pop(context); _requestLoanForService(value); }, icon: const Icon(Icons.handshake_outlined), label: const Text('Demander ce prêt contre service')),
      ])));
    });
  }

  Future<void> _publishListing() async {
    final formKey = GlobalKey<FormState>();
    final title = TextEditingController();
    final description = TextEditingController();
    final wantedTitle = TextEditingController();
    final wantedDescription = TextEditingController();
    final category = TextEditingController();
    final city = TextEditingController();
    final estimated = TextEditingController();
    final loanService = TextEditingController();
    String type = 'GOODS';
    String mode = 'EXCHANGE';
    bool busy = false;
    await showDialog<void>(context: context, builder: (dialogContext) => StatefulBuilder(builder: (context, setDialogState) => AlertDialog(
      title: const Text('Publier une annonce'),
      content: SizedBox(width: 440, child: Form(key: formKey, child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        DropdownButtonFormField<String>(value: mode, decoration: const InputDecoration(labelText: 'Nature de la proposition'), items: const [DropdownMenuItem(value: 'EXCHANGE', child: Text('Échanger')), DropdownMenuItem(value: 'DONATION', child: Text('Donner gratuitement, sans contrepartie')), DropdownMenuItem(value: 'LOAN_FOR_SERVICE', child: Text('Prêter un bien contre un service')), DropdownMenuItem(value: 'LOAN_FREE', child: Text('Prêter gratuitement, avec restitution'))], onChanged: busy ? null : (v) => setDialogState(() { mode = v ?? 'EXCHANGE'; if (mode == 'LOAN_FREE' || mode == 'LOAN_FOR_SERVICE') type = 'GOODS'; })),
        DropdownButtonFormField<String>(value: type, decoration: const InputDecoration(labelText: 'Type'), items: [const DropdownMenuItem(value: 'GOODS', child: Text('Bien')), if (mode != 'LOAN_FREE' && mode != 'LOAN_FOR_SERVICE') const DropdownMenuItem(value: 'SERVICE', child: Text('Service'))], onChanged: busy || mode == 'LOAN_FREE' || mode == 'LOAN_FOR_SERVICE' ? null : (v) => setDialogState(() => type = v ?? 'GOODS')),
        if (mode == 'LOAN_FOR_SERVICE') TextFormField(controller: loanService, decoration: const InputDecoration(labelText: 'Service attendu en contrepartie'), minLines: 2, maxLines: 3, maxLength: 1000, validator: (v) => mode == 'LOAN_FOR_SERVICE' && (v ?? '').trim().length < 10 ? 'Décrivez le service attendu (10 caractères minimum)' : null),
        TextFormField(controller: title, decoration: const InputDecoration(labelText: 'Titre'), maxLength: 140, validator: (v) => (v ?? '').trim().length < 3 ? '3 caractères minimum' : null),
        TextFormField(controller: description, decoration: const InputDecoration(labelText: 'Description'), minLines: 2, maxLines: 5, maxLength: 5000, validator: (v) => (v ?? '').trim().length < 10 ? '10 caractères minimum' : null),
        if (mode == 'EXCHANGE') TextFormField(controller: wantedTitle, decoration: const InputDecoration(labelText: 'Ce que vous recherchez (important pour SWAP)'), maxLength: 140, validator: (v) => (v != null && v.trim().isNotEmpty && v.trim().length < 2) ? '2 caractères minimum' : null),
        if (mode == 'EXCHANGE') TextFormField(controller: wantedDescription, decoration: const InputDecoration(labelText: 'Précisions sur ce que vous recherchez (facultatif)'), minLines: 2, maxLines: 3, maxLength: 2000, validator: (v) => (v != null && v.trim().isNotEmpty && v.trim().length < 5) ? '5 caractères minimum' : null),

        TextFormField(controller: category, decoration: const InputDecoration(labelText: 'Catégorie'), validator: (v) => (v ?? '').trim().isEmpty ? 'Catégorie obligatoire' : null),
        TextFormField(controller: city, decoration: const InputDecoration(labelText: 'Ville'), validator: (v) => (v ?? '').trim().isEmpty ? 'Ville obligatoire' : null),
        TextFormField(controller: estimated, decoration: const InputDecoration(labelText: 'Valeur indicative (MAD, facultatif)'), keyboardType: const TextInputType.numberWithOptions(decimal: true), validator: (v) { if ((v ?? '').trim().isEmpty) return null; return num.tryParse(v!.trim()) == null || num.parse(v.trim()) < 0 ? 'Valeur invalide' : null; }),
      ])))),
      actions: [TextButton(onPressed: busy ? null : () => Navigator.pop(dialogContext), child: const Text('Annuler')), OutlinedButton.icon(onPressed: busy ? null : () async {
        if (!formKey.currentState!.validate()) return;
        setDialogState(() => busy = true);
        try {
          await widget.api.createListing(listingType: type, listingMode: mode, wantedTitle: mode == 'EXCHANGE' ? wantedTitle.text.trim() : null, wantedDescription: mode == 'EXCHANGE' ? wantedDescription.text.trim() : null, loanServiceDescription: mode == 'LOAN_FOR_SERVICE' ? loanService.text.trim() : null, title: title.text.trim(), description: description.text.trim(), category: category.text.trim(), city: city.text.trim(), estimatedValue: estimated.text.trim().isEmpty ? null : num.parse(estimated.text.trim()), status: 'DRAFT');
          if (dialogContext.mounted) Navigator.pop(dialogContext);
          if (mounted) { setState(() { _myListings = widget.api.myListings(); _listings = widget.api.searchListings(city: _city.text, category: _category.text, listingMode: _listingModeFilter.isEmpty ? null : _listingModeFilter); }); ScaffoldMessenger.of(this.context).showSnackBar(const SnackBar(content: Text('Brouillon enregistré. Vous pourrez le reprendre dans Mes annonces.'))); }
        } on TrocApiException catch (e) {
          setDialogState(() => busy = false);
          if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(SnackBar(content: Text('Publication impossible : ${e.message}')));
        } catch (_) {
          setDialogState(() => busy = false);
          if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.')));
        }
      }, icon: const Icon(Icons.save_outlined), label: const Text('Enregistrer brouillon')), FilledButton(onPressed: busy ? null : () async {
        if (!formKey.currentState!.validate()) return;
        setDialogState(() => busy = true);
        try {
          await widget.api.createListing(listingType: type, listingMode: mode, wantedTitle: mode == 'EXCHANGE' ? wantedTitle.text.trim() : null, wantedDescription: mode == 'EXCHANGE' ? wantedDescription.text.trim() : null, loanServiceDescription: mode == 'LOAN_FOR_SERVICE' ? loanService.text.trim() : null, title: title.text.trim(), description: description.text.trim(), category: category.text.trim(), city: city.text.trim(), estimatedValue: estimated.text.trim().isEmpty ? null : num.parse(estimated.text.trim()), status: 'PUBLISHED');
          if (dialogContext.mounted) Navigator.pop(dialogContext);
          if (mounted) { setState(() { _myListings = widget.api.myListings(); _listings = widget.api.searchListings(city: _city.text, category: _category.text, listingMode: _listingModeFilter.isEmpty ? null : _listingModeFilter); }); ScaffoldMessenger.of(this.context).showSnackBar(const SnackBar(content: Text('Annonce publiée.'))); }
        } on TrocApiException catch (e) {
          setDialogState(() => busy = false);
          if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(SnackBar(content: Text('Publication impossible : ${e.message}')));
        } catch (_) {
          setDialogState(() => busy = false);
          if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.')));
        }
      }, child: Text(busy ? 'Publication…' : 'Publier'))],
    )));
    title.dispose(); description.dispose(); wantedTitle.dispose(); wantedDescription.dispose(); category.dispose(); city.dispose(); estimated.dispose(); loanService.dispose();
  }

  Future<void> _editListing(Map value) async {
    final id = value['id']?.toString();
    if (id == null || id.isEmpty) return;
    final formKey = GlobalKey<FormState>();
    final title = TextEditingController(text: value['title']?.toString() ?? '');
    final description = TextEditingController(text: value['description']?.toString() ?? '');
    final wantedTitle = TextEditingController(text: value['wantedTitle']?.toString() ?? '');
    final wantedDescription = TextEditingController(text: value['wantedDescription']?.toString() ?? '');
    final category = TextEditingController(text: value['category']?.toString() ?? '');
    final city = TextEditingController(text: value['city']?.toString() ?? '');
    final estimated = TextEditingController(text: value['estimatedValue']?.toString() ?? '');
    final loanService = TextEditingController(text: value['loanServiceDescription']?.toString() ?? '');
    String type = value['listingType']?.toString() == 'SERVICE' ? 'SERVICE' : 'GOODS';
    String mode = value['listingMode']?.toString() ?? 'EXCHANGE';
    bool busy = false;
    await showDialog<void>(context: context, builder: (dialogContext) => StatefulBuilder(builder: (context, setDialogState) => AlertDialog(
      title: const Text('Modifier mon annonce'),
      content: SizedBox(width: 440, child: Form(key: formKey, child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
        DropdownButtonFormField<String>(value: mode, decoration: const InputDecoration(labelText: 'Nature de la proposition'), items: const [DropdownMenuItem(value: 'EXCHANGE', child: Text('Échanger')), DropdownMenuItem(value: 'DONATION', child: Text('Donner gratuitement, sans contrepartie')), DropdownMenuItem(value: 'LOAN_FOR_SERVICE', child: Text('Prêter un bien contre un service')), DropdownMenuItem(value: 'LOAN_FREE', child: Text('Prêter gratuitement, avec restitution'))], onChanged: busy ? null : (v) => setDialogState(() { mode = v ?? 'EXCHANGE'; if (mode == 'LOAN_FOR_SERVICE' || mode == 'LOAN_FREE') type = 'GOODS'; })),
        if (mode == 'LOAN_FOR_SERVICE') TextFormField(controller: loanService, decoration: const InputDecoration(labelText: 'Service attendu en contrepartie'), minLines: 2, maxLines: 3, maxLength: 1000, validator: (v) => mode == 'LOAN_FOR_SERVICE' && (v ?? '').trim().length < 10 ? 'Décrivez le service attendu (10 caractères minimum)' : null),
        DropdownButtonFormField<String>(value: type, decoration: const InputDecoration(labelText: 'Type'), items: [const DropdownMenuItem(value: 'GOODS', child: Text('Bien')), if (mode != 'LOAN_FOR_SERVICE' && mode != 'LOAN_FREE') const DropdownMenuItem(value: 'SERVICE', child: Text('Service'))], onChanged: busy || mode == 'LOAN_FOR_SERVICE' || mode == 'LOAN_FREE' ? null : (v) => setDialogState(() => type = v ?? 'GOODS')),
        TextFormField(controller: title, decoration: const InputDecoration(labelText: 'Titre'), maxLength: 140, validator: (v) => (v ?? '').trim().length < 3 ? '3 caractères minimum' : null),
        TextFormField(controller: description, decoration: const InputDecoration(labelText: 'Description'), minLines: 2, maxLines: 5, maxLength: 5000, validator: (v) => (v ?? '').trim().length < 10 ? '10 caractères minimum' : null),
        if (mode == 'EXCHANGE') TextFormField(controller: wantedTitle, decoration: const InputDecoration(labelText: 'Ce que vous recherchez (important pour SWAP)'), maxLength: 140, validator: (v) => (v != null && v.trim().isNotEmpty && v.trim().length < 2) ? '2 caractères minimum' : null),
        if (mode == 'EXCHANGE') TextFormField(controller: wantedDescription, decoration: const InputDecoration(labelText: 'Précisions sur ce que vous recherchez (facultatif)'), minLines: 2, maxLines: 3, maxLength: 2000),

        TextFormField(controller: category, decoration: const InputDecoration(labelText: 'Catégorie'), validator: (v) => (v ?? '').trim().isEmpty ? 'Catégorie obligatoire' : null),
        TextFormField(controller: city, decoration: const InputDecoration(labelText: 'Ville'), validator: (v) => (v ?? '').trim().isEmpty ? 'Ville obligatoire' : null),
        TextFormField(controller: estimated, decoration: const InputDecoration(labelText: 'Valeur indicative (MAD, facultatif)'), keyboardType: const TextInputType.numberWithOptions(decimal: true), validator: (v) { if ((v ?? '').trim().isEmpty) return null; final n = num.tryParse(v!.trim()); return n == null || n < 0 ? 'Valeur invalide' : null; }),
      ])))),
      actions: [TextButton(onPressed: busy ? null : () => Navigator.pop(dialogContext), child: const Text('Annuler')), FilledButton(onPressed: busy ? null : () async {
        if (!formKey.currentState!.validate()) return;
        setDialogState(() => busy = true);
        try {
          await widget.api.updateListing(id, listingType: type, listingMode: mode, wantedTitle: mode == 'EXCHANGE' ? wantedTitle.text.trim() : null, wantedDescription: mode == 'EXCHANGE' ? wantedDescription.text.trim() : null, loanServiceDescription: mode == 'LOAN_FOR_SERVICE' ? loanService.text.trim() : null, title: title.text.trim(), description: description.text.trim(), category: category.text.trim(), city: city.text.trim(), estimatedValue: estimated.text.trim().isEmpty ? null : num.parse(estimated.text.trim()));
          if (dialogContext.mounted) Navigator.pop(dialogContext);
          if (mounted) { setState(() => _myListings = widget.api.myListings()); ScaffoldMessenger.of(this.context).showSnackBar(const SnackBar(content: Text('Annonce mise à jour.'))); }
        } on TrocApiException catch (e) {
          setDialogState(() => busy = false);
          if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(SnackBar(content: Text('Modification impossible : ${e.message}')));
        } catch (_) {
          setDialogState(() => busy = false);
          if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.')));
        }
      }, child: Text(busy ? 'Enregistrement…' : 'Enregistrer'))],
    )));
    title.dispose(); description.dispose(); wantedTitle.dispose(); wantedDescription.dispose(); category.dispose(); city.dispose(); estimated.dispose(); loanService.dispose();
  }

  Future<void> _publishDraft(Map value) async {
    final id = value['id']?.toString();
    if (id == null || id.isEmpty) return;
    final confirmed = await showDialog<bool>(context: context, builder: (dialogContext) => AlertDialog(
      title: const Text('Publier ce brouillon ?'),
      content: const Text('L’annonce sera visible par les autres membres et pourra déclencher des alertes correspondant à leurs recherches sauvegardées.'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('Pas encore')),
        FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: const Text('Publier')),
      ],
    ));
    if (confirmed != true) return;
    try {
      await widget.api.updateListingStatus(id, 'PUBLISHED');
      if (mounted) {
        setState(() { _myListings = widget.api.myListings(); _listings = widget.api.searchListings(city: _city.text, category: _category.text, listingMode: _listingModeFilter.isEmpty ? null : _listingModeFilter); });
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Brouillon publié.')));
      }
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Publication impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.')));
    }
  }

  Future<void> _archiveListing(Map value) async {
    final id = value['id']?.toString();
    if (id == null || id.isEmpty) return;
    final confirmed = await showDialog<bool>(context: context, builder: (dialogContext) => AlertDialog(
      title: const Text('Archiver cette annonce ?'),
      content: const Text('Elle ne sera plus proposée dans les résultats publics. Les annonces réservées ou verrouillées ne peuvent pas être archivées.'),
      actions: [TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('Garder')), FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: const Text('Archiver'))],
    ));
    if (confirmed != true) return;
    try {
      await widget.api.updateListingStatus(id, 'ARCHIVED');
      if (mounted) { setState(() { _myListings = widget.api.myListings(); _listings = widget.api.searchListings(city: _city.text, category: _category.text, listingMode: _listingModeFilter.isEmpty ? null : _listingModeFilter); }); ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Annonce archivée.'))); }
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Archivage impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.')));
    }
  }

  Future<void> _manageListingPhotos(Map value) async {
    final listingId = value['id']?.toString();
    if (listingId == null || listingId.isEmpty) return;
    final picker = ImagePicker();
    var photos = <Map<String, dynamic>>[];
    var busy = false;
    String? loadError;
    try { photos = await widget.api.listingPhotos(listingId); }
    on TrocApiException catch (e) { loadError = e.message; }
    catch (_) { loadError = 'Serveur inaccessible.'; }
    await showDialog<void>(context: context, builder: (dialogContext) => StatefulBuilder(builder: (context, setDialogState) {
      Future<void> move(int index, int delta) async {
        if (busy) return;
        final target = index + delta;
        if (target < 0 || target >= photos.length) return;
        final reordered = List<Map<String, dynamic>>.from(photos);
        final item = reordered.removeAt(index); reordered.insert(target, item);
        setDialogState(() => busy = true);
        try { photos = await widget.api.reorderListingPhotos(listingId, reordered.map((p) => p['id'].toString()).toList()); }
        on TrocApiException catch (e) { if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(SnackBar(content: Text('Réorganisation impossible : ${e.message}'))); }
        catch (_) { if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.'))); }
        if (dialogContext.mounted) setDialogState(() => busy = false);
      }
      Future<void> remove(Map<String, dynamic> photo) async {
        setDialogState(() => busy = true);
        try { await widget.api.deleteListingPhoto(listingId, photo['id'].toString()); photos.removeWhere((p) => p['id'] == photo['id']); await widget.api.reorderListingPhotos(listingId, photos.map((p) => p['id'].toString()).toList()).then((v) => photos = v); }
        on TrocApiException catch (e) { if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(SnackBar(content: Text('Suppression impossible : ${e.message}'))); }
        catch (_) { if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.'))); }
        if (dialogContext.mounted) setDialogState(() => busy = false);
      }
      return AlertDialog(
        title: const Text('Galerie de mon annonce'),
        content: SizedBox(width: 480, child: ConstrainedBox(constraints: const BoxConstraints(maxHeight: 440), child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('Les photos restent privées jusqu’à leur validation. Vous pouvez consulter leur statut, les réordonner et les supprimer.'),
          const SizedBox(height: 10),
          if (loadError != null) ListTile(leading: const Icon(Icons.error_outline), title: Text(loadError)),
          if (busy && photos.isEmpty) const Padding(padding: EdgeInsets.all(18), child: CircularProgressIndicator()),
          if (!busy && photos.isEmpty && loadError == null) const ListTile(leading: Icon(Icons.photo_library_outlined), title: Text('Aucune photo pour cette annonce.')),
          Flexible(child: ListView.builder(shrinkWrap: true, itemCount: photos.length, itemBuilder: (context, index) {
            final photo = photos[index];
            final status = photo['moderationStatus']?.toString() ?? 'PENDING';
            final statusLabel = switch (status) { 'APPROVED' => 'Approuvée', 'REJECTED' => 'Refusée', _ => 'En attente de modération' };
            final reason = photo['moderationReason']?.toString();
            return Card(child: ListTile(
              leading: ClipRRect(borderRadius: BorderRadius.circular(8), child: SizedBox(width: 64, height: 64, child: FutureBuilder<Uint8List>(
                future: widget.api.ownerListingPhotoBytes(listingId, photo['id'].toString()),
                builder: (context, snapshot) => snapshot.hasData
                    ? Image.memory(snapshot.data!, fit: BoxFit.cover, errorBuilder: (_, __, ___) => const Icon(Icons.broken_image_outlined))
                    : snapshot.hasError ? const Icon(Icons.broken_image_outlined) : const Center(child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))),
              ))),
              title: Text('Photo ${index + 1} · $statusLabel'),
              subtitle: Text('${photo['contentType'] ?? ''} · ${((photo['byteSize'] as num?)?.toInt() ?? 0) ~/ 1024} Ko${reason != null && reason.isNotEmpty ? '\nMotif : $reason' : ''}'),
              trailing: Wrap(children: [
                IconButton(tooltip: 'Monter', onPressed: busy || index == 0 ? null : () => move(index, -1), icon: const Icon(Icons.arrow_upward)),
                IconButton(tooltip: 'Descendre', onPressed: busy || index == photos.length - 1 ? null : () => move(index, 1), icon: const Icon(Icons.arrow_downward)),
                IconButton(tooltip: 'Supprimer', onPressed: busy ? null : () => remove(photo), icon: const Icon(Icons.delete_outline)),
              ]),
            ));
          })),
          if (busy && photos.isNotEmpty) const LinearProgressIndicator(),
        ]))),
        actions: [
          TextButton(onPressed: busy ? null : () => Navigator.pop(dialogContext), child: const Text('Fermer')),
          FilledButton.icon(onPressed: busy || photos.length >= 8 ? null : () async {
            final file = await picker.pickImage(source: ImageSource.gallery, imageQuality: 88, maxWidth: 2400, maxHeight: 2400);
            if (file == null || !dialogContext.mounted) return;
            final extension = file.name.toLowerCase().split('.').last;
            final contentType = switch (extension) { 'jpg' || 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', _ => '' };
            if (contentType.isEmpty) { ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Format non accepté. Choisissez JPEG, PNG ou WebP.'))); return; }
            final bytes = await file.readAsBytes();
            if (bytes.isEmpty || bytes.length > 8 * 1024 * 1024) { if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('La photo doit peser moins de 8 Mo.'))); return; }
            setDialogState(() => busy = true);
            try { await widget.api.uploadListingPhoto(listingId, bytes, contentType); photos = await widget.api.listingPhotos(listingId); if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Photo envoyée. Elle attend la validation de la modération.'))); }
            on TrocApiException catch (e) { if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(SnackBar(content: Text('Envoi impossible : ${e.message}'))); }
            catch (_) { if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.'))); }
            if (dialogContext.mounted) setDialogState(() => busy = false);
          }, icon: const Icon(Icons.add_photo_alternate_outlined), label: const Text('Ajouter une photo')),
        ],
      );
    }));
  }

  Widget _myListingResults() => FutureBuilder<List<dynamic>>(future: _myListings, builder: (context, snapshot) {
    if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
    if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Impossible de charger vos annonces'));
    final items = snapshot.data ?? [];
    if (items.isEmpty) return const ListTile(leading: Icon(Icons.inventory_2_outlined), title: Text('Vous n’avez pas encore publié d’annonce.'));
    return Column(children: items.map((item) { final value = item is Map ? item : <String, dynamic>{}; final status = value['status']?.toString() ?? 'PUBLISHED'; return Card(child: ListTile(leading: Icon(status == 'DRAFT' ? Icons.edit_note_outlined : Icons.sell_outlined), title: Text(value['title']?.toString() ?? 'Annonce'), subtitle: Text('${value['category'] ?? ''} · ${value['city'] ?? ''} · ${status == 'DRAFT' ? 'BROUILLON' : status}'), onTap: () => _showListing(value), trailing: PopupMenuButton<String>(tooltip: 'Gérer l’annonce', onSelected: (action) { if (action == 'edit') _editListing(value); if (action == 'publish') _publishDraft(value); if (action == 'archive') _archiveListing(value); if (action == 'photos') _manageListingPhotos(value); }, itemBuilder: (_) => [const PopupMenuItem(value: 'edit', child: ListTile(dense: true, leading: Icon(Icons.edit_outlined), title: Text('Modifier / reprendre'))), if (status == 'DRAFT') const PopupMenuItem(value: 'publish', child: ListTile(dense: true, leading: Icon(Icons.publish_outlined), title: Text('Publier le brouillon'))), const PopupMenuItem(value: 'photos', child: ListTile(dense: true, leading: Icon(Icons.photo_library_outlined), title: Text('Gérer les photos'))), if (status != 'ARCHIVED') const PopupMenuItem(value: 'archive', child: ListTile(dense: true, leading: Icon(Icons.archive_outlined), title: Text('Archiver')))]))); }).toList());
  });

  Widget _listingResults() => FutureBuilder<List<dynamic>>(
    future: _listings,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
      if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Annonces indisponibles'), subtitle: Text('Tirez vers le bas pour réessayer.'));
      final items = snapshot.data ?? [];
      if (items.isEmpty) return const ListTile(leading: Icon(Icons.search_off), title: Text('Aucune annonce trouvée'), subtitle: Text('Essayez une autre ville ou catégorie.'));
      return Column(children: items.map((item) {
        final value = item is Map ? item : <String, dynamic>{};
        final title = value['title']?.toString() ?? 'Annonce sans titre';
        final description = value['description']?.toString() ?? '';
        final coverPhotoId = value['coverPhotoId']?.toString() ?? '';
        final metadata = [value['city'], value['category'], value['listingType']].where((v) => v != null && v.toString().isNotEmpty).join(' · ');
        final leading = coverPhotoId.isEmpty
            ? const CircleAvatar(child: Icon(Icons.swap_horiz))
            : ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: Image.network(
                  Uri.parse(widget.api.baseUrl).resolve('/api/v1/listing-photos/${Uri.encodeComponent(coverPhotoId)}').toString(),
                  width: 56,
                  height: 56,
                  fit: BoxFit.cover,
                  cacheWidth: 168,
                  cacheHeight: 168,
                  frameBuilder: (context, child, frame, wasSynchronouslyLoaded) =>
                      wasSynchronouslyLoaded || frame != null
                          ? child
                          : Container(width: 56, height: 56, color: Theme.of(context).colorScheme.surfaceContainerHighest),
                  errorBuilder: (context, error, stackTrace) =>
                      Container(width: 56, height: 56, color: Theme.of(context).colorScheme.surfaceContainerHighest,
                        child: const Icon(Icons.image_not_supported_outlined)),
                ),
              );
        return Card(child: ListTile(
          leading: leading,
          title: Text(title, maxLines: 2, overflow: TextOverflow.ellipsis),
          subtitle: Text([metadata, description].where((v) => v.isNotEmpty).join('\n'), maxLines: 3, overflow: TextOverflow.ellipsis),
          isThreeLine: description.isNotEmpty,
          onTap: () => _showListing(value),
          trailing: IconButton(
            tooltip: _favoriteIds.contains(value['id']?.toString() ?? '') ? 'Retirer des favoris' : 'Ajouter aux favoris',
            onPressed: () => _toggleFavorite(Map<String, dynamic>.from(value)),
            icon: Icon(_favoriteIds.contains(value['id']?.toString() ?? '') ? Icons.favorite : Icons.favorite_border),
          ),
        ));
      }).toList());
    },
  );

  Future<void> _reviseExchangeTerms(Map<String, dynamic> exchange) async {
    final exchangeId = exchange['id']?.toString() ?? '';
    if (exchangeId.isEmpty) return;
    final controller = TextEditingController(text: exchange['terms']?.toString() ?? '');
    final assignments = exchange['listingAssignments'] is List
        ? (exchange['listingAssignments'] as List).whereType<Map>().map((entry) => Map<String, dynamic>.from(entry)).toList()
        : <Map<String, dynamic>>[];
    final ownAssignments = assignments.where((entry) => entry['offeredByUserId']?.toString() == widget.userId).toList();
    if (ownAssignments.length != 1) {
      controller.dispose();
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible d’identifier votre annonce dans cet échange.')));
      return;
    }

    List<Map<String, dynamic>> ownPublished = [];
    try {
      ownPublished = (await widget.api.myListings())
          .where((entry) => entry is Map && entry['status'] == 'PUBLISHED' && entry['ownerUserId']?.toString() == widget.userId)
          .map((entry) => Map<String, dynamic>.from(entry as Map))
          .toList();
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible de charger vos annonces. Réessayez.')));
      controller.dispose();
      return;
    }
    if (!mounted) { controller.dispose(); return; }

    final currentListingId = ownAssignments.first['listingId']?.toString();
    String? selectedListingId = currentListingId;
    bool busy = false;
    await showDialog<void>(context: context, builder: (dialogContext) => StatefulBuilder(builder: (context, setDialogState) => AlertDialog(
      title: const Text('Négocier les conditions'),
      content: SizedBox(width: 440, child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        TextField(controller: controller, minLines: 3, maxLines: 6, maxLength: 3000,
          decoration: const InputDecoration(labelText: 'Conditions proposées', hintText: 'Décrivez les conditions de remise et de rendez-vous…', border: OutlineInputBorder())),
        const SizedBox(height: 16),
        DropdownButtonFormField<String>(
          value: selectedListingId,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Votre annonce dans cet échange', border: OutlineInputBorder()),
          items: [
            ...ownAssignments.map((entry) => DropdownMenuItem<String>(value: entry['listingId']?.toString(), child: Text('Conserver : ${entry['title'] ?? 'annonce actuelle'}', overflow: TextOverflow.ellipsis))),
            ...ownPublished.where((entry) => entry['id']?.toString() != currentListingId).map((entry) => DropdownMenuItem<String>(value: entry['id']?.toString(), child: Text('Remplacer par : ${entry['title'] ?? 'annonce'}', overflow: TextOverflow.ellipsis))),
          ],
          onChanged: busy ? null : (value) => setDialogState(() => selectedListingId = value),
        ),
        const SizedBox(height: 10),
        const Text('Les annonces des autres participants seront conservées. Toute modification crée une nouvelle version et annule les accords précédents : chacun devra accepter à nouveau.'),
        if (ownPublished.where((entry) => entry['id']?.toString() != currentListingId).isEmpty)
          const Padding(padding: EdgeInsets.only(top: 8), child: Text('Vous n’avez pas d’autre annonce publiée disponible pour un remplacement.')),
      ]))),
      actions: [
        TextButton(onPressed: busy ? null : () => Navigator.pop(dialogContext), child: const Text('Annuler')),
        FilledButton(onPressed: busy || selectedListingId == null ? null : () async {
          setDialogState(() => busy = true);
          try {
            final revisedAssignments = assignments
                .where((entry) => entry['offeredByUserId']?.toString() != widget.userId)
                .map((entry) => <String, String>{'listingId': entry['listingId'].toString(), 'offeredByUserId': entry['offeredByUserId'].toString()})
                .toList();
            revisedAssignments.add({'listingId': selectedListingId!, 'offeredByUserId': widget.userId});
            await widget.api.reviseExchange(exchangeId, terms: controller.text, listings: revisedAssignments);
            if (dialogContext.mounted) Navigator.pop(dialogContext);
            if (!mounted) return;
            setState(() => _exchanges = widget.api.myExchanges());
            ScaffoldMessenger.of(this.context).showSnackBar(const SnackBar(content: Text('Nouvelle version envoyée. Les accords précédents sont réinitialisés.')));
          } on TrocApiException catch (e) {
            setDialogState(() => busy = false);
            final message = switch (e.message) {
              'LISTING_ALREADY_CLAIMED' => 'Cette annonce est déjà engagée dans un autre échange.',
              'LISTING_NOT_AVAILABLE_OR_NOT_OWNED' => 'Cette annonce n’est plus disponible ou ne vous appartient pas.',
              'INVALID_LISTING_ASSIGNMENT' => 'La composition des annonces ne respecte pas les règles de cet échange.',
              'REVISION_NOT_ALLOWED' => 'La négociation ne peut plus être modifiée à ce stade.',
              _ => 'Modification impossible : ${e.message}',
            };
            if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(SnackBar(content: Text(message)));
          } catch (_) {
            setDialogState(() => busy = false);
            if (dialogContext.mounted) ScaffoldMessenger.of(dialogContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
          }
        }, child: busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Envoyer la modification')),
      ],
    )));
    controller.dispose();
  }

  Future<void> _showExchangeMessages(String exchangeId) async {
    final composer = TextEditingController();
    var messagesFuture = widget.api.exchangeMessages(exchangeId);
    var sending = false;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (sheetContext) => StatefulBuilder(
        builder: (context, setSheetState) => SafeArea(
          child: Padding(
            padding: EdgeInsets.fromLTRB(16, 8, 16, MediaQuery.of(context).viewInsets.bottom + 16),
            child: SizedBox(
              height: MediaQuery.of(context).size.height * .72,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Messages de l’échange', style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: 8),
                  Expanded(
                    child: FutureBuilder<List<Map<String, dynamic>>>(
                      future: messagesFuture,
                      builder: (context, snapshot) {
                        if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: CircularProgressIndicator());
                        if (snapshot.hasError) return const Center(child: Text('Messages indisponibles. Réessayez.'));
                        final messages = snapshot.data ?? [];
                        if (messages.isEmpty) return const Center(child: Text('Aucun message. Vous pouvez démarrer la conversation.'));
                        final unreadIds = messages.where((message) => message['senderUserId']?.toString() != widget.userId && message['id'] != null).map((message) => message['id'].toString()).toList();
                        if (unreadIds.isNotEmpty) unawaited(widget.api.markExchangeMessagesRead(exchangeId, unreadIds).catchError((_) {}));
                        return ListView.builder(
                          reverse: true,
                          itemCount: messages.length,
                          itemBuilder: (context, index) {
                            final message = messages[index];
                            final mine = message['senderUserId']?.toString() == widget.userId;
                            return Align(
                              alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
                              child: Container(
                                constraints: const BoxConstraints(maxWidth: 300),
                                margin: const EdgeInsets.symmetric(vertical: 4),
                                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                                decoration: BoxDecoration(
                                  color: mine ? Theme.of(context).colorScheme.primaryContainer : Theme.of(context).colorScheme.surfaceContainerHighest,
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  Text(mine ? 'Vous' : 'Participant', style: Theme.of(context).textTheme.labelSmall),
                                  const SizedBox(height: 3),
                                  Text(message['body']?.toString() ?? ''),
                                  if (message['createdAt'] != null) Text(message['createdAt'].toString(), style: Theme.of(context).textTheme.labelSmall),
                                ]),
                              ),
                            );
                          },
                        );
                      },
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(children: [
                    Expanded(child: TextField(
                      controller: composer,
                      minLines: 1,
                      maxLines: 3,
                      textCapitalization: TextCapitalization.sentences,
                      decoration: const InputDecoration(hintText: 'Écrire un message…', border: OutlineInputBorder(), isDense: true),
                    )),
                    const SizedBox(width: 8),
                    IconButton.filled(
                      tooltip: 'Envoyer',
                      onPressed: sending ? null : () async {
                        final body = composer.text.trim();
                        if (body.isEmpty) return;
                        setSheetState(() => sending = true);
                        try {
                          await widget.api.sendExchangeMessage(exchangeId, body);
                          composer.clear();
                          messagesFuture = widget.api.exchangeMessages(exchangeId);
                          if (sheetContext.mounted) setSheetState(() => sending = false);
                        } on TrocApiException catch (error) {
                          if (sheetContext.mounted) setSheetState(() => sending = false);
                          if (sheetContext.mounted) ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content: Text('Envoi impossible : ${error.message}')));
                        } catch (_) {
                          if (sheetContext.mounted) setSheetState(() => sending = false);
                          if (sheetContext.mounted) ScaffoldMessenger.of(sheetContext).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
                        }
                      },
                      icon: sending ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.send),
                    ),
                  ]),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    composer.dispose();
  }

  Future<void> _showExchangeHistory(String exchangeId) async {
    try {
      final versions = await widget.api.exchangeTermsHistory(exchangeId);
      if (!mounted) return;
      await showDialog<void>(context: context, builder: (dialogContext) => AlertDialog(
        title: const Text('Historique des conditions'),
        content: SizedBox(width: double.maxFinite, child: versions.isEmpty
          ? const Text('Aucune version enregistrée.')
          : ListView(shrinkWrap: true, children: versions.map((entry) {
              final version = entry is Map ? entry : <String, dynamic>{};
              final number = version['version']?.toString() ?? '?';
              final terms = version['terms']?.toString().trim();
              final date = version['createdAt']?.toString() ?? '';
              return ListTile(isThreeLine: true, title: Text('Version $number'), subtitle: Text([if (terms != null && terms.isNotEmpty) terms else 'Aucune condition particulière', if (date.isNotEmpty) date].join('\n')));
            }).toList())),
        actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Fermer'))],
      ));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Historique indisponible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Impossible de charger l’historique.')));
    }
  }

  Future<void> _rejectExchange(String exchangeId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Refuser cette proposition ?'),
        content: const Text('Le refus mettra fin à cette proposition pour tous les participants et libérera les annonces concernées.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('Retour')),
          FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: const Text('Confirmer le refus')),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await widget.api.rejectExchange(exchangeId);
      if (!mounted) return;
      setState(() => _exchanges = widget.api.myExchanges());
      if (_soundEnabled) TrocSound.play(TrocSoundCue.error);
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Proposition refusée. Les annonces sont libérées.')));
    } on TrocApiException catch (e) {
      final message = e.message == 'EXCHANGE_NOT_REJECTABLE'
          ? 'Cette proposition ne peut plus être refusée à ce stade.'
          : 'Refus impossible : ${e.message}';
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }

  Future<void> _withdrawExchangeReadiness(String exchangeId) async {
    try {
      await widget.api.withdrawExchangeReadiness(exchangeId);
      await _refresh();
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('La préparation collective est réinitialisée. Tous devront confirmer à nouveau.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Retrait impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }

  Future<void> _confirmExchangeReadiness(String exchangeId) async {
    try {
      final result = await widget.api.confirmExchangeReadiness(exchangeId);
      await _refresh();
      if (!mounted) return;
      final allReady = result['allReady'] == true || result['state'] == 'IN_PROGRESS';
      if (_soundEnabled) TrocSound.play(TrocSoundCue.accept);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(allReady ? 'Tous les participants sont prêts. Les remises peuvent commencer ensemble.' : 'Votre confirmation est enregistrée. Attendez que tous les participants aient confirmé leur présence avant toute remise.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Confirmation impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }

  Future<void> _handOverListing(String exchangeId, String listingId) async {
    try {
      await widget.api.handOverExchangeListing(exchangeId, listingId);
      await _refresh();
      if (mounted) {
        if (_soundEnabled) TrocSound.play(TrocSoundCue.tap);
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Remise déclarée. Le destinataire doit maintenant confirmer la réception.')));
      }
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Déclaration impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }

  Future<void> _confirmListingReceipt(String exchangeId, String listingId, {required bool received, String? reason}) async {
    try {
      await widget.api.confirmExchangeListingReceipt(exchangeId, listingId, received: received, reason: reason);
      await _refresh();
      if (mounted) {
        if (_soundEnabled) TrocSound.play(received ? TrocSoundCue.accept : TrocSoundCue.error);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(received ? 'Réception confirmée.' : 'Contestation enregistrée. L’échange est gelé pour examen.')));
      }
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Action impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }

  Future<void> _confirmExchangeCompletion(String exchangeId) async {
    try {
      final result = await widget.api.confirmExchangeCompletion(exchangeId);
      await _refresh();
      if (!mounted) return;
      final completed = result['state'] == 'COMPLETED';
      if (_soundEnabled) TrocSound.play(completed ? TrocSoundCue.complete : TrocSoundCue.accept);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(completed ? 'Tous les participants ont confirmé. Échange terminé.' : 'Votre confirmation est enregistrée. Attendez celles des autres participants.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Confirmation impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }

  Future<void> _contestListingReceipt(String exchangeId, String listingId) async {
    final controller = TextEditingController();
    final reason = await showDialog<String>(context: context, builder: (dialogContext) => AlertDialog(
      title: const Text('Contester la remise'),
      content: TextField(controller: controller, minLines: 2, maxLines: 4, decoration: const InputDecoration(labelText: 'Motif de la contestation', hintText: 'Décrivez le problème')),
      actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Annuler')), FilledButton(onPressed: () => Navigator.pop(dialogContext, controller.text.trim()), child: const Text('Envoyer'))],
    ));
    controller.dispose();
    if (reason != null && reason.trim().isNotEmpty) await _confirmListingReceipt(exchangeId, listingId, received: false, reason: reason.trim());
  }

  Future<void> _consentToExchange(String exchangeId) async {
    try {
      await widget.api.consentToExchange(exchangeId);
      if (!mounted) return;
      setState(() => _exchanges = widget.api.myExchanges());
      if (_soundEnabled) TrocSound.play(TrocSoundCue.accept);
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Votre accord est enregistré. L’échange sera accepté lorsque tous les participants auront consenti.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Impossible de confirmer : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }


  Future<void> _actOnLoan(String id, String action) async {
    String? reason;
    if (action == 'DISPUTE') {
      final controller = TextEditingController();
      reason = await showDialog<String>(context: context, builder: (dialogContext) => AlertDialog(
        title: const Text('Signaler un litige'),
        content: TextField(controller: controller, minLines: 2, maxLines: 4, maxLength: 1000, decoration: const InputDecoration(labelText: 'Expliquez le problème (10 caractères minimum)')),
        actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Annuler')), FilledButton(onPressed: () => Navigator.pop(dialogContext, controller.text.trim()), child: const Text('Signaler'))],
      ));
      controller.dispose();
      if (reason == null || reason.trim().length < 10) return;
    }
    try {
      await widget.api.actOnLoan(id, action, reason: reason);
      if (!mounted) return;
      setState(() => _loans = widget.api.myLoans());
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Votre action a été enregistrée.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Action impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }

  Future<void> _requestLoanForService(Map listing) async {
    final listingId = listing['id']?.toString();
    final serviceDescription = listing['loanServiceDescription']?.toString().trim() ?? '';
    if (listingId == null || listingId.isEmpty || serviceDescription.length < 10) return;
    final now = DateTime.now();
    final loanDue = await showDatePicker(context: context, initialDate: now.add(const Duration(days: 7)), firstDate: now.add(const Duration(days: 1)), lastDate: now.add(const Duration(days: 365)), helpText: 'Date prévue de restitution du bien');
    if (loanDue == null || !mounted) return;
    final serviceDue = await showDatePicker(context: context, initialDate: loanDue.add(const Duration(days: 1)), firstDate: loanDue, lastDate: loanDue.add(const Duration(days: 365)), helpText: 'Date prévue du service convenu');
    if (serviceDue == null || !mounted) return;
    final accepted = await showDialog<bool>(context: context, builder: (dialogContext) => AlertDialog(
      title: const Text('Confirmer la demande'),
      content: Text('Vous demandez ce bien en acceptant le service annoncé :\n\n$serviceDescription\n\nRestitution du bien : ${loanDue.day.toString().padLeft(2, '0')}/${loanDue.month.toString().padLeft(2, '0')}/${loanDue.year}\nService prévu au plus tard : ${serviceDue.day.toString().padLeft(2, '0')}/${serviceDue.month.toString().padLeft(2, '0')}/${serviceDue.year}\n\nLe propriétaire devra encore accepter votre demande.'),
      actions: [TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('Annuler')), FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: const Text('J’accepte et je demande'))],
    ));
    if (accepted != true || !mounted) return;
    try {
      await widget.api.createLoanRequest(listingId, serviceDescription: serviceDescription, loanDueAt: DateTime(loanDue.year, loanDue.month, loanDue.day, 18), serviceDueAt: DateTime(serviceDue.year, serviceDue.month, serviceDue.day, 18));
      if (!mounted) return;
      setState(() => _loans = widget.api.myLoans());
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Demande de prêt contre service envoyée. Le propriétaire doit encore l’accepter.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Demande impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.')));
    }
  }

  Future<void> _requestFreeLoan(Map listing) async {
    final listingId = listing['id']?.toString();
    if (listingId == null || listingId.isEmpty) return;
    final now = DateTime.now();
    final due = await showDatePicker(context: context, initialDate: now.add(const Duration(days: 7)), firstDate: now.add(const Duration(days: 1)), lastDate: now.add(const Duration(days: 365)));
    if (due == null) return;
    try {
      await widget.api.createFreeLoanRequest(listingId, loanDueAt: DateTime(due.year, due.month, due.day, 18));
      if (!mounted) return;
      setState(() => _freeLoans = widget.api.myFreeLoans());
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Demande de prêt gratuit envoyée. Seul le retour du bien est attendu.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Demande impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.')));
    }
  }

  Future<void> _actOnFreeLoan(String id, String action) async {
    String? reason;
    if (action == 'DISPUTE') {
      final controller = TextEditingController();
      reason = await showDialog<String>(context: context, builder: (dialogContext) => AlertDialog(
        title: const Text('Signaler un litige'),
        content: TextField(controller: controller, minLines: 2, maxLines: 4, maxLength: 1000, decoration: const InputDecoration(labelText: 'Expliquez le problème (10 caractères minimum)')),
        actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Annuler')), FilledButton(onPressed: () => Navigator.pop(dialogContext, controller.text.trim()), child: const Text('Signaler'))],
      ));
      controller.dispose();
      if (reason == null || reason.trim().length < 10) return;
    }
    try {
      await widget.api.actOnFreeLoan(id, action, reason: reason);
      if (!mounted) return;
      setState(() => _freeLoans = widget.api.myFreeLoans());
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Votre action a été enregistrée.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Action impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible.')));
    }
  }

  Widget _freeLoanResults() => FutureBuilder<List<dynamic>>(
    future: _freeLoans,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
      if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Impossible de charger les prêts gratuits'), subtitle: Text('Tirez vers le bas pour réessayer.'));
      final items = snapshot.data ?? [];
      if (items.isEmpty) return const ListTile(leading: Icon(Icons.inventory_outlined), title: Text('Aucun prêt gratuit'), subtitle: Text('Vos prêts temporaires sans contrepartie apparaîtront ici.'));
      const labels = {'REQUESTED':'Demande en attente','ACCEPTED':'Prêt accepté','ITEM_HANDED_OVER':'Objet remis','ITEM_RETURNED_PENDING_CONFIRMATION':'Restitution à confirmer','COMPLETED':'Bien restitué','CANCELLED':'Refusé ou annulé','DISPUTED':'Litige'};
      return Column(children: items.whereType<Map>().map((raw) {
        final loan = Map<String, dynamic>.from(raw); final id = loan['id']?.toString() ?? ''; final state = loan['state']?.toString() ?? '';
        final lender = loan['lenderUserId']?.toString() == widget.userId; final borrower = loan['borrowerUserId']?.toString() == widget.userId;
        final actions = <String>[];
        if (state == 'REQUESTED' && lender) actions.addAll(['ACCEPT','REJECT']);
        if (state == 'ACCEPTED' && lender) actions.add('HAND_OVER_ITEM');
        if (state == 'ITEM_HANDED_OVER' && borrower) actions.add('REPORT_ITEM_RETURN');
        if (state == 'ITEM_RETURNED_PENDING_CONFIRMATION' && lender) actions.add('CONFIRM_ITEM_RETURN');
        if (lender && ['REQUESTED','ACCEPTED'].contains(state)) actions.add('CANCEL');
        if (!['COMPLETED','CANCELLED','DISPUTED'].contains(state) && (lender || borrower)) actions.add('DISPUTE');
        const actionLabels = {'ACCEPT':'Accepter','REJECT':'Refuser','HAND_OVER_ITEM':'Confirmer la remise','REPORT_ITEM_RETURN':'Signaler la restitution','CONFIRM_ITEM_RETURN':'Confirmer le retour','CANCEL':'Annuler','DISPUTE':'Signaler un litige'};
        return Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [const Icon(Icons.inventory_outlined), const SizedBox(width: 8), Expanded(child: Text('Prêt gratuit ${id.length > 8 ? id.substring(0,8) : id}', style: Theme.of(context).textTheme.titleMedium)), Chip(label: Text(labels[state] ?? state))]),
          Text('Rôle : ${lender ? 'prêteur' : borrower ? 'emprunteur' : 'non défini'}'),
          const Text('Aucune contrepartie : seul le retour du même bien est attendu.'),
          Text('Restitution prévue : ${loan['loanDueAt'] ?? 'Non précisée'}'),
          if ((loan['disputeReason']?.toString() ?? '').isNotEmpty) Text('Litige : ${loan['disputeReason']}'),
          if (actions.isNotEmpty) Wrap(alignment: WrapAlignment.end, spacing: 6, children: actions.map((action) => OutlinedButton(onPressed: id.isEmpty ? null : () => _actOnFreeLoan(id, action), child: Text(actionLabels[action] ?? action))).toList()),
        ])));
      }).toList());
    },
  );

  Future<void> _requestDonation(Map listing) async {
    final id = listing['id']?.toString();
    if (id == null || id.isEmpty) return;
    try {
      await widget.api.createDonationRequest(id);
      if (!mounted) return;
      setState(() { _donations = widget.api.myDonations(); _tab = 5; });
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Demande de don envoyée au propriétaire.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Demande impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }

  Future<void> _actOnDonation(String id, String action) async {
    String? reason;
    if (action == 'DISPUTE') {
      final controller = TextEditingController();
      reason = await showDialog<String>(context: context, builder: (dialogContext) => AlertDialog(
        title: const Text('Signaler un problème'),
        content: TextField(controller: controller, minLines: 2, maxLines: 4, maxLength: 1000, decoration: const InputDecoration(labelText: 'Expliquez le problème (10 caractères minimum)')),
        actions: [TextButton(onPressed: () => Navigator.pop(dialogContext), child: const Text('Annuler')), FilledButton(onPressed: () => Navigator.pop(dialogContext, controller.text.trim()), child: const Text('Signaler'))],
      ));
      controller.dispose();
      if (reason == null || reason.trim().length < 10) return;
    }
    try {
      await widget.api.actOnDonation(id, action, reason: reason);
      if (!mounted) return;
      setState(() => _donations = widget.api.myDonations());
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Votre action a été enregistrée.')));
    } on TrocApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Action impossible : ${e.message}')));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Serveur inaccessible. Réessayez.')));
    }
  }

  Widget _donationResults() => FutureBuilder<List<dynamic>>(
    future: _donations,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
      if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Impossible de charger les dons'), subtitle: Text('Tirez vers le bas pour réessayer.'));
      final items = snapshot.data ?? [];
      if (items.isEmpty) return const ListTile(leading: Icon(Icons.volunteer_activism_outlined), title: Text('Aucun don'), subtitle: Text('Vos demandes et dons acceptés apparaîtront ici.'));
      const labels = {'REQUESTED':'Demande en attente','ACCEPTED':'Don accepté','HANDED_OVER':'Remise déclarée','COMPLETED':'Don reçu','REJECTED':'Demande refusée','CANCELLED':'Demande annulée','DISPUTED':'Litige'};
      return Column(children: items.whereType<Map>().map((raw) {
        final donation = Map<String, dynamic>.from(raw);
        final id = donation['id']?.toString() ?? '';
        final state = donation['state']?.toString() ?? '';
        final owner = donation['ownerUserId']?.toString() == widget.userId;
        final recipient = donation['recipientUserId']?.toString() == widget.userId;
        final actions = <String>[];
        if (state == 'REQUESTED' && owner) actions.addAll(['ACCEPT','REJECT']);
        if (state == 'REQUESTED' && recipient) actions.add('CANCEL');
        if (state == 'ACCEPTED' && owner) actions.add('HAND_OVER');
        if (state == 'HANDED_OVER' && recipient) actions.add('CONFIRM_RECEIPT');
        if (['ACCEPTED','HANDED_OVER'].contains(state) && (owner || recipient)) actions.add('DISPUTE');
        String actionLabel(String a) => {'ACCEPT':'Accepter le don','REJECT':'Refuser','CANCEL':'Retirer ma demande','HAND_OVER':'Confirmer la remise','CONFIRM_RECEIPT':'Confirmer la réception','DISPUTE':'Signaler un problème'}[a] ?? a;
        return Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [const Icon(Icons.volunteer_activism_outlined), const SizedBox(width: 8), Expanded(child: Text('Don ${id.length > 8 ? id.substring(0,8) : id}', style: Theme.of(context).textTheme.titleMedium)), Chip(label: Text(labels[state] ?? state))]),
          Text('Rôle : ${owner ? 'donateur' : recipient ? 'bénéficiaire' : 'non défini'}'),
          const Text('Don gratuit : aucune contrepartie, aucun service et aucune obligation de réciprocité.'),
          if ((donation['disputeReason']?.toString() ?? '').isNotEmpty) Text('Motif du litige : ${donation['disputeReason']}'),
          if (actions.isNotEmpty) Wrap(alignment: WrapAlignment.end, spacing: 6, children: actions.map((a) => OutlinedButton(onPressed: id.isEmpty ? null : () => _actOnDonation(id, a), child: Text(actionLabel(a)))).toList()),
        ])));
      }).toList());
    },
  );

  Widget _loanResults() => FutureBuilder<List<dynamic>>(
    future: _loans,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
      if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Impossible de charger les prêts'), subtitle: Text('Tirez vers le bas pour réessayer.'));
      final items = snapshot.data ?? [];
      if (items.isEmpty) return const ListTile(leading: Icon(Icons.handshake_outlined), title: Text('Aucun prêt en cours'), subtitle: Text('Vos demandes de prêt contre service apparaîtront ici.'));
      const labels = {'REQUESTED':'Demande en attente','ACCEPTED':'Prêt accepté','ITEM_HANDED_OVER':'Objet remis','ITEM_RETURNED_PENDING_CONFIRMATION':'Restitution à confirmer','ITEM_RETURNED':'Objet restitué','SERVICE_REPORTED':'Service déclaré effectué','COMPLETED':'Terminé','CANCELLED':'Refusé ou annulé','DISPUTED':'Litige'};
      return Column(children: items.whereType<Map>().map((raw) {
        final loan = Map<String, dynamic>.from(raw);
        final id = loan['id']?.toString() ?? '';
        final state = loan['state']?.toString() ?? '';
        final lender = loan['lenderUserId']?.toString() == widget.userId;
        final borrower = loan['borrowerUserId']?.toString() == widget.userId;
        final actions = <String>[];
        if (state == 'REQUESTED' && lender) { actions.add('ACCEPT'); actions.add('REJECT'); }
        if (state == 'ACCEPTED' && lender) actions.add('HAND_OVER_ITEM');
        if (state == 'ITEM_HANDED_OVER' && borrower) actions.add('REPORT_ITEM_RETURN');
        if (state == 'ITEM_RETURNED_PENDING_CONFIRMATION' && lender) actions.add('CONFIRM_ITEM_RETURN');
        if (state == 'ITEM_RETURNED' && borrower) actions.add('REPORT_SERVICE_DONE');
        if (state == 'SERVICE_REPORTED' && lender) actions.add('CONFIRM_SERVICE_DONE');
        if (lender && state == 'ACCEPTED') actions.add('CANCEL');
        if (!['COMPLETED','CANCELLED','DISPUTED'].contains(state) && (lender || borrower)) actions.add('DISPUTE');
        String actionLabel(String a) => {'ACCEPT':'Accepter','REJECT':'Refuser la demande','HAND_OVER_ITEM':'Confirmer la remise','REPORT_ITEM_RETURN':'Signaler la restitution','CONFIRM_ITEM_RETURN':'Confirmer la restitution','REPORT_SERVICE_DONE':'Déclarer le service effectué','CONFIRM_SERVICE_DONE':'Confirmer le service','CANCEL':'Annuler','DISPUTE':'Signaler un litige'}[a] ?? a;
        return Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [const Icon(Icons.handshake_outlined), const SizedBox(width: 8), Expanded(child: Text('Prêt ${id.length > 8 ? id.substring(0,8) : id}', style: Theme.of(context).textTheme.titleMedium)), Chip(label: Text(labels[state] ?? state))]),
          Text('Rôle : ${lender ? 'prêteur' : borrower ? 'emprunteur' : 'non défini'}'),
          const SizedBox(height: 6),
          Text('Service attendu : ${loan['serviceDescription'] ?? 'Non précisé'}'),
          Text('Restitution prévue : ${loan['loanDueAt'] ?? 'Non précisée'}'),
          Text('Service prévu : ${loan['serviceDueAt'] ?? 'Non précisé'}'),
          if (actions.isNotEmpty) Wrap(alignment: WrapAlignment.end, spacing: 6, children: actions.map((a) => OutlinedButton(onPressed: id.isEmpty ? null : () => _actOnLoan(id, a), child: Text(actionLabel(a)))).toList()),
        ])));
      }).toList());
    },
  );

  Widget _circularExchangeFlow(Map<String, dynamic> value) {
    final participants = value['participantIds'] is List
        ? (value['participantIds'] as List).map((id) => id.toString()).toList()
        : <String>[];
    final assignments = value['listingAssignments'] is List
        ? (value['listingAssignments'] as List).whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList()
        : <Map<String, dynamic>>[];
    if (participants.length < 3 || participants.length > 4) return const SizedBox.shrink();
    String shortId(String id) => id.length > 8 ? id.substring(0, 8) : id;
    return Card(
      color: Theme.of(context).colorScheme.surfaceContainerHighest,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Chaîne circulaire proposée', style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 4),
          const Text('Chaque remise affiche le destinataire enregistré par le serveur. En cas de donnée manquante, vérifiez la proposition avant tout transfert.'),
          const SizedBox(height: 10),
          for (var i = 0; i < participants.length; i++) ...[
            Builder(builder: (context) {
              final ownerId = participants[i];
              final offered = assignments.where((a) => a['offeredByUserId']?.toString() == ownerId).toList();
              final title = offered.isEmpty ? 'Annonce non renseignée' : (offered.first['title']?.toString().trim().isNotEmpty == true ? offered.first['title'].toString() : 'Annonce');
              final recipientId = offered.isEmpty ? null : offered.first['recipientUserId']?.toString();
              return Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
                CircleAvatar(radius: 13, child: Text('${i + 1}')),
                const SizedBox(width: 8),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('${shortId(ownerId)} remet : $title', style: const TextStyle(fontWeight: FontWeight.w600)),
                  Text(recipientId == null || recipientId.isEmpty ? 'Destinataire non renseigné — vérification nécessaire' : 'Destinataire : ${shortId(recipientId)}', style: Theme.of(context).textTheme.bodySmall),
                ])),
                const Icon(Icons.arrow_forward, size: 18),
              ]);
            }),
            if (i < participants.length - 1) const Divider(height: 12),
          ],
          const SizedBox(height: 4),
          const Text('Les noms complets et les coordonnées privées ne sont pas affichés ici.'),
        ]),
      ),
    );
  }

  Widget _exchangeResults() => FutureBuilder<List<dynamic>>(
    future: _exchanges,
    builder: (context, snapshot) {
      if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
      if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Impossible de charger les échanges'), subtitle: Text('Tirez vers le bas pour réessayer.'));
      final items = snapshot.data ?? [];
      if (items.isEmpty) return const ListTile(leading: Icon(Icons.swap_horiz), title: Text('Aucun échange pour le moment'), subtitle: Text('Vos propositions apparaîtront ici.'));
      return Column(children: items.map((item) {
        final value = item is Map ? Map<String, dynamic>.from(item) : <String, dynamic>{};
        final id = value['id']?.toString() ?? '';
        final state = value['state']?.toString() ?? 'État indisponible';
        final consents = value['consents'] is Map ? Map<String, dynamic>.from(value['consents'] as Map) : <String, dynamic>{};
        final alreadyConsented = consents[widget.userId] == true;
        final canConsent = id.isNotEmpty && !alreadyConsented && (state == 'PROPOSED' || state == 'NEGOTIATING');
        final assignments = value['listingAssignments'] is List ? (value['listingAssignments'] as List).length : 0;
        return Card(child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [const Icon(Icons.handshake_outlined), const SizedBox(width: 8), Expanded(child: Text('Proposition ${id.isEmpty ? '' : id.substring(0, id.length > 8 ? 8 : id.length)}', style: Theme.of(context).textTheme.titleMedium)), Chip(label: Text(state))]),
          Text('$assignments annonce(s) concernée(s)'),
          if (value['participantIds'] is List && (value['participantIds'] as List).length > 2) _circularExchangeFlow(value),
          Builder(builder: (context) {
            final participantIds = value['participantIds'] is List ? (value['participantIds'] as List).map((x) => x.toString()).toList() : <String>[];
            final acceptedCount = participantIds.where((participant) => consents[participant] == true).length;
            return Padding(padding: const EdgeInsets.only(top: 6), child: Text('Accords : $acceptedCount/${participantIds.isEmpty ? consents.length : participantIds.length}', style: Theme.of(context).textTheme.bodySmall));
          }),
          if (value['listingAssignments'] is List) ...(value['listingAssignments'] as List).whereType<Map>().map((listing) => Padding(padding: const EdgeInsets.only(top: 4), child: Text('• ${listing['title'] ?? 'Annonce'} — ${listing['city'] ?? 'Ville non précisée'}'))),
          if (value['transfers'] is List && value['listingAssignments'] is List) ...[
            const Divider(),
            Text('Remises et réceptions', style: Theme.of(context).textTheme.titleSmall),
            for (final raw in (value['listingAssignments'] as List).whereType<Map>()) Builder(builder: (context) {
              final listing = Map<String, dynamic>.from(raw);
              final transfers = (value['transfers'] as List).whereType<Map>().map((item) => Map<String, dynamic>.from(item));
              final matches = transfers.where((item) => item['listingId']?.toString() == listing['listingId']?.toString()).toList();
              final transfer = matches.isEmpty ? <String, dynamic>{} : matches.first;
              final ownerId = listing['offeredByUserId']?.toString();
              final recipientId = listing['recipientUserId']?.toString();
              final status = transfer['status']?.toString() ?? 'UNKNOWN';
              final statusLabel = {'PENDING': 'Remise non déclarée', 'HANDED_OVER': 'Remise déclarée — réception à confirmer', 'RECEIVED': 'Réception confirmée', 'DISPUTED': 'Remise contestée'}[status] ?? 'Statut indisponible';
              return Padding(padding: const EdgeInsets.symmetric(vertical: 5), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${listing['title'] ?? 'Annonce'} : ${ownerId == widget.userId ? 'vous remettez' : 'remise par ${ownerId == null ? 'membre inconnu' : ownerId.substring(0, ownerId.length > 8 ? 8 : ownerId.length)}'} ${recipientId == widget.userId ? 'à vous' : 'au destinataire ${recipientId == null ? 'non renseigné' : recipientId.substring(0, recipientId.length > 8 ? 8 : recipientId.length)}'}.'),
                Text(statusLabel, style: Theme.of(context).textTheme.bodySmall),
                if (state == 'IN_PROGRESS' && status == 'PENDING' && ownerId == widget.userId && listing['listingId'] != null)
                  Align(alignment: Alignment.centerRight, child: OutlinedButton.icon(onPressed: () => _handOverListing(id, listing['listingId'].toString()), icon: const Icon(Icons.local_shipping_outlined), label: const Text('Déclarer la remise'))),
                if (state == 'IN_PROGRESS' && status == 'HANDED_OVER' && recipientId == widget.userId && listing['listingId'] != null)
                  Wrap(alignment: WrapAlignment.end, spacing: 6, children: [TextButton.icon(onPressed: () => _confirmListingReceipt(id, listing['listingId'].toString(), received: true), icon: const Icon(Icons.check_circle_outline), label: const Text('Réception confirmée')), TextButton.icon(onPressed: () => _contestListingReceipt(id, listing['listingId'].toString()), icon: const Icon(Icons.report_outlined), label: const Text('Contester'))]),
              ]));
            }),
          ],
          if (state == 'IN_PROGRESS' && value['transfers'] is List) Builder(builder: (context) {
            final transfers = (value['transfers'] as List).whereType<Map>().toList();
            final allReceived = transfers.isNotEmpty && transfers.every((item) => item['status'] == 'RECEIVED');
            final confirmations = value['completionConfirmations'] is Map
                ? Map<String, dynamic>.from(value['completionConfirmations'] as Map)
                : <String, dynamic>{};
            final alreadyConfirmed = confirmations[widget.userId] == true;
            if (!allReceived) return const SizedBox.shrink();
            return Padding(padding: const EdgeInsets.only(top: 8), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Toutes les réceptions sont confirmées. Chaque participant doit maintenant confirmer la réalisation globale de l’échange.'),
              if (alreadyConfirmed) const Text('Votre confirmation finale est enregistrée.'),
              if (!alreadyConfirmed) Align(alignment: Alignment.centerRight, child: FilledButton.icon(
                onPressed: () => _confirmExchangeCompletion(id),
                icon: const Icon(Icons.task_alt),
                label: const Text('Confirmer la fin de l’échange'),
              )),
            ]));
          }),
          if (value['terms'] is String && (value['terms'] as String).trim().isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(value['terms'].toString())),
          if (id.isNotEmpty && (state == 'PROPOSED' || state == 'NEGOTIATING')) Wrap(alignment: WrapAlignment.end, spacing: 8, children: [TextButton.icon(onPressed: () => _showExchangeHistory(id), icon: const Icon(Icons.history), label: const Text('Historique')), OutlinedButton.icon(onPressed: () => _reviseExchangeTerms(value), icon: const Icon(Icons.edit_note), label: const Text('Négocier')), TextButton.icon(onPressed: () => _rejectExchange(id), icon: const Icon(Icons.close), label: const Text('Refuser'))]),
          if (id.isNotEmpty && (state == 'ACCEPTED' || state == 'IN_PROGRESS')) Align(alignment: Alignment.centerRight, child: TextButton.icon(onPressed: () => _showExchangeHistory(id), icon: const Icon(Icons.history), label: const Text('Historique des conditions'))),
          const SizedBox(height: 8),
          if (id.isNotEmpty) Align(alignment: Alignment.centerRight, child: OutlinedButton.icon(onPressed: () => _showExchangeMessages(id), icon: const Icon(Icons.chat_bubble_outline), label: const Text('Messages'))),
          if (alreadyConsented) const Row(children: [Icon(Icons.check_circle, color: Colors.green, size: 18), SizedBox(width: 6), Text('Votre accord est enregistré')]),
          if (state == 'ACCEPTED' || state == 'IN_PROGRESS') ...[
            Builder(builder: (context) {
              final ready = value['readinessConfirmations'] is Map ? Map<String, dynamic>.from(value['readinessConfirmations'] as Map) : <String, dynamic>{};
              final readyCount = ready.values.where((v) => v == true).length;
              final total = value['participantIds'] is List ? (value['participantIds'] as List).length : (ready.length > 0 ? ready.length : 2);
              final mineReady = ready[widget.userId] == true;
              return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Présence collective : $readyCount/$total confirmations. Chacun confirme que tous sont réunis et que les biens sont prêts.'),
                if (state == 'ACCEPTED' && !mineReady) Align(alignment: Alignment.centerRight, child: FilledButton.icon(onPressed: () => _confirmExchangeReadiness(id), icon: const Icon(Icons.groups), label: const Text('Nous sommes tous présents et prêts'))),
                if (state == 'ACCEPTED' && mineReady) ...[const Text('Votre disponibilité est confirmée. Ne remettez aucun bien avant que tous les participants soient prêts.'), Align(alignment: Alignment.centerRight, child: TextButton(onPressed: () => _withdrawExchangeReadiness(id), child: const Text('Retirer ma confirmation')))],
                if (state == 'IN_PROGRESS') const Text('Tous les participants ont confirmé leur disponibilité. Les remises coordonnées peuvent commencer.'),
              ]);
            }),
          ],
          if (canConsent) Align(alignment: Alignment.centerRight, child: FilledButton.icon(onPressed: () => _consentToExchange(id), icon: const Icon(Icons.check), label: const Text('Donner mon accord'))),
          if (!alreadyConsented && !canConsent && (state == 'ACCEPTED' || state == 'IN_PROGRESS')) const Text('Cet échange a déjà reçu tous les accords requis.'),
        ])));
      }).toList());
    },
  );

  Future<void> _showSoundSettings() async {
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Réglages sonores'),
          content: SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _soundEnabled,
            title: const Text('Sons des interactions'),
            subtitle: const Text('Une signature sonore originale, discrète et désactivable.'),
            onChanged: (enabled) {
              setState(() => _soundEnabled = enabled);
              unawaited(TrocSound.updateEnabled(enabled));
              setDialogState(() {});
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

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('TROC'), actions: [
      IconButton(tooltip: 'Mes favoris', onPressed: _showFavorites, icon: Icon(_favoriteIds.isEmpty ? Icons.favorite_border : Icons.favorite)),
      IconButton(tooltip: 'Sons', onPressed: _showSoundSettings, icon: Icon(_soundEnabled ? Icons.volume_up_outlined : Icons.volume_off_outlined)),
      IconButton(tooltip: 'Déconnexion', onPressed: () async { await widget.api.logout(); if (context.mounted) Navigator.of(context).pushAndRemoveUntil(MaterialPageRoute(builder: (_) => const ApiSetupScreen()), (_) => false); }, icon: const Icon(Icons.logout)),
    ]),
    body: RefreshIndicator(onRefresh: _refresh, child: ListView(padding: const EdgeInsets.all(20), children: [
      Text('Bienvenue', style: Theme.of(context).textTheme.headlineMedium), Text(widget.email), const SizedBox(height: 20),
      if (_space == 3) ...[
        Text('Votre activité', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 10),
        Wrap(spacing: 7, runSpacing: 7, children: [
          for (final entry in const [(1, 'Échanges', Icons.handshake_outlined), (3, 'Prêts contre service', Icons.handshake), (4, 'Prêts gratuits', Icons.inventory_outlined), (5, 'Dons', Icons.volunteer_activism_outlined), (6, 'Alertes', Icons.notifications_outlined), (7, 'Suggestions', Icons.auto_awesome)])
            ChoiceChip(label: Text(entry.$2), avatar: Icon(entry.$3, size: 17), selected: _tab == entry.$1, onSelected: (_) { setState(() => _tab = entry.$1); if (_soundEnabled) TrocSound.play(TrocSoundCue.tap); if (entry.$1 == 6) { _loadNotifications(); _loadSavedSearches(); } if (entry.$1 == 7) _loadSwapMatches(); }),
        ]),
        const SizedBox(height: 14),
      ],
      if (_space == 1) ...[
        Text('Mes favoris', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 8),
        FutureBuilder<List<Map<String, dynamic>>>(future: _favorites, builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) return const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()));
          if (snapshot.hasError) return const ListTile(leading: Icon(Icons.cloud_off), title: Text('Favoris indisponibles'), subtitle: Text('Tirez vers le bas pour réessayer.'));
          final items = snapshot.data ?? [];
          if (items.isEmpty) return const Card(child: ListTile(leading: Icon(Icons.favorite_border), title: Text('Aucun favori pour le moment'), subtitle: Text('Enregistrez une annonce depuis Découvrir.')));
          return Column(children: items.map((item) => Card(child: ListTile(leading: const Icon(Icons.favorite), title: Text(item['title']?.toString() ?? 'Annonce'), subtitle: Text('${item['category'] ?? ''} · ${item['city'] ?? ''}'), trailing: IconButton(tooltip: 'Retirer des favoris', onPressed: () => _toggleFavorite(item), icon: const Icon(Icons.favorite)), onTap: () => _showListing(item)))).toList());
        }),
      ] else if (_tab == 0 && _space == 0) ...[
        Row(children: [Expanded(child: Text('Trouver un échange', style: Theme.of(context).textTheme.titleLarge)), OutlinedButton.icon(onPressed: _chooseCircularExchangeSize, icon: const Icon(Icons.hub_outlined), label: const Text('Créer un échange circulaire (3 à 4)'))]), const SizedBox(height: 12),
        TextField(controller: _city, textInputAction: TextInputAction.search, decoration: const InputDecoration(labelText: 'Ville', hintText: 'Ex. Casablanca', prefixIcon: Icon(Icons.location_city), border: OutlineInputBorder()), onSubmitted: (_) => _loadListings()),
        const SizedBox(height: 8), TextField(controller: _category, textInputAction: TextInputAction.search, decoration: const InputDecoration(labelText: 'Catégorie', prefixIcon: Icon(Icons.category_outlined), border: OutlineInputBorder()), onSubmitted: (_) => _loadListings()),
        const SizedBox(height: 8), DropdownButtonFormField<String>(value: _listingModeFilter, decoration: const InputDecoration(labelText: 'Mode', border: OutlineInputBorder()), items: const [DropdownMenuItem(value: '', child: Text('Tous les modes')), DropdownMenuItem(value: 'EXCHANGE', child: Text('Échange')), DropdownMenuItem(value: 'DONATION', child: Text('Don gratuit')), DropdownMenuItem(value: 'LOAN_FOR_SERVICE', child: Text('Prêt contre service')), DropdownMenuItem(value: 'LOAN_FREE', child: Text('Prêt gratuit'))], onChanged: (value) { setState(() => _listingModeFilter = value ?? ''); _loadListings(); }),
        const SizedBox(height: 8), Align(alignment: Alignment.centerRight, child: FilledButton.icon(onPressed: _loadListings, icon: const Icon(Icons.search), label: const Text('Rechercher'))),
        Align(alignment: Alignment.centerRight, child: TextButton.icon(onPressed: _saveCurrentSearch, icon: const Icon(Icons.notifications_active_outlined), label: const Text('Enregistrer cette recherche'))),
        const SizedBox(height: 12), _listingResults(),
      ] else if (_tab == 1 && _space == 3) ...[
        Text('Mes échanges', style: Theme.of(context).textTheme.titleLarge), const SizedBox(height: 8), _exchangeResults(),
      ] else if (_tab == 2 && _space == 4) ...[
        Row(children: [Expanded(child: Text('Mes annonces', style: Theme.of(context).textTheme.titleLarge)), FilledButton.icon(onPressed: _publishListing, icon: const Icon(Icons.add), label: const Text('Publier'))]),
        const SizedBox(height: 8), _myListingResults(),
      ] else if (_tab == 3 && _space == 3) ...[
        Text('Mes prêts contre service', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 8),
        const Text('Le prêt est gratuit en argent : l’emprunteur s’engage à rendre l’objet et à réaliser le service convenu. TROC met les membres en relation, sans garantir l’exécution matérielle.'),
        const SizedBox(height: 8), _loanResults(),
      ] else if (_tab == 4 && _space == 3) ...[
        Text('Mes prêts gratuits' , style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 8),
        const Text('Prêt temporaire sans argent ni service en contrepartie. Le retour du même bien est la seule obligation.'),
        const SizedBox(height: 8), _freeLoanResults(),
      ] else if (_tab == 5 && _space == 3) ...[
        Text('Mes dons gratuits', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 8),
        const Text('Un don est entièrement gratuit : le bénéficiaire ne doit aucun service, argent ou retour au donateur.'),
        const SizedBox(height: 8), _donationResults(),
      ] else if (_tab == 6 && _space == 3) ...[
        Row(children: [Expanded(child: Text('Notifications', style: Theme.of(context).textTheme.titleLarge)), if (_unreadNotifications > 0) Chip(label: Text('$_unreadNotifications non lue(s)'))]),
        Align(alignment: Alignment.centerRight, child: TextButton.icon(onPressed: _unreadNotifications == 0 ? null : _markAllNotificationsRead, icon: const Icon(Icons.done_all), label: const Text('Tout marquer comme lu'))),
        _notificationResults(),
        const SizedBox(height: 20),
        Text('Mes recherches sauvegardées', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 8),
        _savedSearchResults(),
      ] else if (_tab == 7 && _space == 3) ...[
        Row(children: [Expanded(child: Text('Suggestions intelligentes', style: Theme.of(context).textTheme.titleLarge)), IconButton(onPressed: _loadSwapMatches, icon: const Icon(Icons.refresh))]),
        const Text('TROC recherche des échanges directs et des chaînes de 3 à 4 participants. Les suggestions ne valent jamais accord : chacun décide librement.'),
        const SizedBox(height: 12), _swapMatchResults(),
      ],
    ])),
    bottomNavigationBar: NavigationBar(selectedIndex: _space, onDestinationSelected: (value) {
      if (_space == value) return;
      if (value == 2) { _publishListing(); return; }
      setState(() {
        _space = value;
        if (value == 0) _tab = 0;
        if (value == 1) _loadFavorites(rebuild: false);
        if (value == 3 && ![1, 3, 4, 5, 6, 7].contains(_tab)) _tab = 1;
        if (value == 4) _tab = 2;
      });
      if (_soundEnabled) TrocSound.play(TrocSoundCue.tap);
      if (value == 3 && _tab == 6) { _loadNotifications(); _loadSavedSearches(); }
      if (value == 3 && _tab == 7) _loadSwapMatches();
    }, destinations: [
      const NavigationDestination(icon: Icon(Icons.search), label: 'Découvrir'),
      const NavigationDestination(icon: Icon(Icons.favorite_border), label: 'Favoris'),
      const NavigationDestination(icon: Icon(Icons.add_circle_outline), label: 'Publier'),
      NavigationDestination(icon: Badge(isLabelVisible: _unreadNotifications > 0, label: Text('$_unreadNotifications'), child: const Icon(Icons.bolt_outlined)), label: 'Activité'),
      const NavigationDestination(icon: Icon(Icons.person_outline), label: 'Profil'),
    ]),
  );
}
