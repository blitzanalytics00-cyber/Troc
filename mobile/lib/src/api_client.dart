import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class TrocApiException implements Exception {
  const TrocApiException(this.message, this.statusCode);
  final String message;
  final int statusCode;
  @override
  String toString() => message;
}

class TrocApiClient {
  TrocApiClient({required this.baseUrl, http.Client? client, FlutterSecureStorage? storage})
      : _client = client ?? http.Client(),
        _storage = storage ?? const FlutterSecureStorage();

  final String baseUrl;
  final http.Client _client;
  final FlutterSecureStorage _storage;
  static const _tokenKey = 'troc_access_token';

  Uri _uri(String path) => Uri.parse(baseUrl).resolve(path);

  Future<http.Response> _send(http.Request request) async {
    try {
      final streamed = await _client.send(request).timeout(const Duration(seconds: 30));
      return await http.Response.fromStream(streamed).timeout(const Duration(seconds: 30));
    } on TimeoutException {
      throw const TrocApiException('REQUEST_TIMEOUT', 408);
    }
  }

  Future<Map<String, dynamic>> _request(String method, String path,
      {Map<String, dynamic>? body, bool authenticated = false}) async {
    final token = authenticated ? await _storage.read(key: _tokenKey) : null;
    final headers = <String, String>{'accept': 'application/json'};
    if (body != null) headers['content-type'] = 'application/json';
    if (token != null && token.isNotEmpty) headers['authorization'] = 'Bearer $token';
    final request = http.Request(method, _uri(path))..headers.addAll(headers);
    if (body != null) request.body = jsonEncode(body);
    final response = await _send(request);
    final decoded = response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final message = decoded is Map<String, dynamic> ? (decoded['error'] as String? ?? 'REQUEST_FAILED') : 'REQUEST_FAILED';
      throw TrocApiException(message, response.statusCode);
    }
    return decoded is Map<String, dynamic> ? decoded : <String, dynamic>{};
  }

  Future<Map<String, dynamic>> login(String email, String password) async {
    final result = await _request('POST', '/api/v1/auth/token', body: {'email': email, 'password': password});
    final token = result['token'];
    if (token is! String || token.isEmpty) throw const TrocApiException('INVALID_TOKEN_RESPONSE', 502);
    await _storage.write(key: _tokenKey, value: token);
    return Map<String, dynamic>.from(result['user'] as Map);
  }

  Future<Map<String, dynamic>> register(String email, String password) async {
    final result = await _request('POST', '/api/v1/auth/register', body: {'email': email, 'password': password});
    return Map<String, dynamic>.from(result['user'] as Map);
  }

  Future<List<dynamic>> searchListings({String? city, String? category, String? listingType, String? listingMode, int limit = 20, int offset = 0}) async {
    final query = <String, String>{'limit': '$limit', 'offset': '$offset'};
    if (city != null && city.trim().isNotEmpty) query['city'] = city.trim();
    if (category != null && category.trim().isNotEmpty) query['category'] = category.trim();
    if (listingType != null && listingType.trim().isNotEmpty) query['listingType'] = listingType.trim();
    if (listingMode != null && listingMode.trim().isNotEmpty) query['listingMode'] = listingMode.trim();
    final result = await _request('GET', '/api/v1/listings?${Uri(queryParameters: query).query}');
    final value = result['listings'];
    return value is List ? value : <dynamic>[];
  }

  Future<List<Map<String, dynamic>>> notifications({int limit = 30, int offset = 0, bool unreadOnly = false, String category = 'ALL'}) async {
    final query = Uri(queryParameters: {'limit': '$limit', 'offset': '$offset', 'unreadOnly': '$unreadOnly', 'category': category}).query;
    final result = await _request('GET', '/api/v1/notifications?$query', authenticated: true);
    final value = result['notifications'];
    return value is List ? value.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
  }

  Future<int> unreadNotificationCount() async {
    final result = await _request('GET', '/api/v1/notifications?limit=1&offset=0', authenticated: true);
    final count = result['unreadCount'];
    return count is int ? count : int.tryParse(count?.toString() ?? '') ?? 0;
  }

  Future<void> markNotificationRead(String id) async {
    await _request('PATCH', '/api/v1/notifications/${Uri.encodeComponent(id)}/read', authenticated: true);
  }

  Future<void> markAllNotificationsRead() async {
    await _request('POST', '/api/v1/notifications/read-all', authenticated: true);
  }

  Future<Map<String, dynamic>> swapMatches({int limit = 30, int maxChainSize = 4}) async {
    final query = Uri(queryParameters: {
      'limit': '${limit.clamp(1, 50)}',
      'maxChainSize': '${maxChainSize.clamp(3, 4)}',
    }).query;
    return _request('GET', '/api/v1/swaps/matches?$query', authenticated: true);
  }

  Future<List<Map<String, dynamic>>> myFavorites({int limit = 50, int offset = 0}) async {
    final result = await _request('GET', '/api/v1/my/favorites?limit=${limit.clamp(1, 100)}&offset=${offset < 0 ? 0 : offset}', authenticated: true);
    final value = result['listings'];
    return value is List ? value.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
  }

  Future<void> addFavorite(String listingId) async {
    if (listingId.trim().isEmpty) throw const TrocApiException('INVALID_LISTING_ID', 400);
    await _request('POST', '/api/v1/my/favorites', authenticated: true, body: {'listingId': listingId});
  }

  Future<bool> removeFavorite(String listingId) async {
    final result = await _request('DELETE', '/api/v1/my/favorites/${Uri.encodeComponent(listingId)}', authenticated: true);
    return result['removed'] == true;
  }

  Future<List<Map<String, dynamic>>> savedSearches() async {
    final result = await _request('GET', '/api/v1/my/saved-searches', authenticated: true);
    final value = result['searches'];
    return value is List ? value.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
  }

  Future<Map<String, dynamic>> createSavedSearch({required String name, String? city, String? category, String? listingType, String? listingMode}) async {
    final result = await _request('POST', '/api/v1/my/saved-searches', authenticated: true, body: {
      'name': name,
      if (city != null && city.trim().isNotEmpty) 'city': city.trim(),
      if (category != null && category.trim().isNotEmpty) 'category': category.trim(),
      if (listingType != null && listingType.trim().isNotEmpty) 'listingType': listingType.trim(),
      if (listingMode != null && listingMode.trim().isNotEmpty) 'listingMode': listingMode.trim(),
    });
    final value = result['savedSearch'];
    if (value is! Map) throw const TrocApiException('INVALID_SAVED_SEARCH_RESPONSE', 502);
    return Map<String, dynamic>.from(value);
  }

  Future<Map<String, dynamic>> setSavedSearchActive(String id, bool isActive) async {
    final result = await _request('PATCH', '/api/v1/my/saved-searches/${Uri.encodeComponent(id)}/active', authenticated: true, body: {'isActive': isActive});
    final value = result['savedSearch'];
    if (value is! Map) throw const TrocApiException('INVALID_SAVED_SEARCH_RESPONSE', 502);
    return Map<String, dynamic>.from(value);
  }

  Future<bool> deleteSavedSearch(String id) async {
    final result = await _request('DELETE', '/api/v1/my/saved-searches/${Uri.encodeComponent(id)}', authenticated: true);
    return result['removed'] == true;
  }

  Future<void> setSwapFeedback(String listingId, String feedback) async {
    if (!const ['INTERESTED', 'NOT_INTERESTED', 'HIDE_LISTING'].contains(feedback)) {
      throw const TrocApiException('INVALID_SWAP_FEEDBACK', 400);
    }
    await _request('POST', '/api/v1/swaps/feedback', authenticated: true,
        body: {'listingId': listingId, 'feedback': feedback});
  }

  Future<void> deleteSwapFeedback(String listingId) async {
    await _request('DELETE', '/api/v1/swaps/feedback/${Uri.encodeComponent(listingId)}', authenticated: true);
  }

  Future<List<dynamic>> myListings() async {
    final result = await _request('GET', '/api/v1/my/listings?limit=50&offset=0', authenticated: true);
    final value = result['listings'];
    return value is List ? value : <dynamic>[];
  }

  Future<Map<String, dynamic>> updateListing(String id, {required String listingType, String listingMode = 'EXCHANGE', String? loanServiceDescription, String? wantedTitle, String? wantedDescription, required String title, required String description, required String category, required String city, num? estimatedValue}) async {
    final result = await _request('PUT', '/api/v1/listings/${Uri.encodeComponent(id)}', authenticated: true, body: {
      'listingType': listingType, 'listingMode': listingMode, 'title': title, 'description': description,
      if (wantedTitle != null && wantedTitle.trim().isNotEmpty) 'wantedTitle': wantedTitle.trim(),
      if (wantedDescription != null && wantedDescription.trim().isNotEmpty) 'wantedDescription': wantedDescription.trim(),
      if (loanServiceDescription != null && loanServiceDescription.trim().isNotEmpty) 'loanServiceDescription': loanServiceDescription.trim(),
      'category': category, 'city': city, if (estimatedValue != null) 'estimatedValue': estimatedValue,
    });
    final listing = result['listing'];
    if (listing is! Map) throw const TrocApiException('INVALID_LISTING_RESPONSE', 502);
    return Map<String, dynamic>.from(listing);
  }

  Future<Map<String, dynamic>> updateListingStatus(String id, String status) async {
    final result = await _request('PATCH', '/api/v1/listings/${Uri.encodeComponent(id)}/status', authenticated: true, body: {'status': status});
    final listing = result['listing'];
    if (listing is! Map) throw const TrocApiException('INVALID_LISTING_RESPONSE', 502);
    return Map<String, dynamic>.from(listing);
  }

  Future<Map<String, dynamic>> publicListing(String listingId) async {
    final result = await _request('GET', '/api/v1/listings/${Uri.encodeComponent(listingId)}');
    final listing = result['listing'];
    final ownerProfile = result['ownerProfile'];
    if (listing is! Map) throw const TrocApiException('INVALID_LISTING_RESPONSE', 502);
    return {
      'listing': Map<String, dynamic>.from(listing),
      if (ownerProfile is Map) 'ownerProfile': Map<String, dynamic>.from(ownerProfile),
    };
  }

  Future<Map<String, dynamic>> publicProfile(String userId) async {
    final result = await _request('GET', '/api/v1/profiles/${Uri.encodeComponent(userId)}');
    final profile = result['profile'];
    if (profile is! Map) throw const TrocApiException('INVALID_PROFILE_RESPONSE', 502);
    return Map<String, dynamic>.from(profile);
  }

  Future<List<dynamic>> publicProfileListings(String userId, {int limit = 20, int offset = 0}) async {
    final query = Uri(queryParameters: {'limit': '$limit', 'offset': '$offset'}).query;
    final result = await _request('GET', '/api/v1/profiles/${Uri.encodeComponent(userId)}/listings?$query');
    final listings = result['listings'];
    return listings is List ? listings : <dynamic>[];
  }

  Future<List<Map<String, dynamic>>> publicListingPhotos(String listingId) async {
    final result = await _request('GET', '/api/v1/listings/${Uri.encodeComponent(listingId)}/photos/public');
    final photos = result['photos'];
    return photos is List ? photos.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
  }

  Future<List<Map<String, dynamic>>> listingPhotos(String listingId) async {
    final result = await _request('GET', '/api/v1/listings/${Uri.encodeComponent(listingId)}/photos', authenticated: true);
    final photos = result['photos'];
    return photos is List ? photos.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
  }

  Future<List<Map<String, dynamic>>> reorderListingPhotos(String listingId, List<String> photoIds) async {
    final result = await _request('PUT', '/api/v1/listings/${Uri.encodeComponent(listingId)}/photos/order', authenticated: true, body: {'photoIds': photoIds});
    final photos = result['photos'];
    return photos is List ? photos.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
  }

  Future<Map<String, dynamic>> uploadListingPhoto(String listingId, Uint8List bytes, String contentType) async {
    final token = await _storage.read(key: _tokenKey);
    if (token == null || token.isEmpty) throw const TrocApiException('AUTHENTICATION_REQUIRED', 401);
    final request = http.Request('POST', _uri('/api/v1/listings/${Uri.encodeComponent(listingId)}/photos'));
    request.headers.addAll({'accept': 'application/json', 'content-type': contentType, 'authorization': 'Bearer $token'});
    request.bodyBytes = bytes;
    final response = await _send(request);
    final decoded = response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final message = decoded is Map<String, dynamic> ? (decoded['error'] as String? ?? 'PHOTO_UPLOAD_FAILED') : 'PHOTO_UPLOAD_FAILED';
      throw TrocApiException(message, response.statusCode);
    }
    final photo = decoded is Map ? decoded['photo'] : null;
    if (photo is! Map) throw const TrocApiException('INVALID_PHOTO_RESPONSE', 502);
    return Map<String, dynamic>.from(photo);
  }

  Future<Uint8List> ownerListingPhotoBytes(String listingId, String photoId) async {
    final token = await _storage.read(key: _tokenKey);
    if (token == null || token.isEmpty) throw const TrocApiException('AUTHENTICATION_REQUIRED', 401);
    final request = http.Request('GET', _uri('/api/v1/listings/${Uri.encodeComponent(listingId)}/photos/${Uri.encodeComponent(photoId)}/content'));
    request.headers.addAll({'accept': 'image/*', 'authorization': 'Bearer $token'});
    final response = await _send(request);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      String message = 'PHOTO_PREVIEW_FAILED';
      try { final decoded = jsonDecode(response.body); if (decoded is Map<String, dynamic>) message = decoded['error'] as String? ?? message; } catch (_) {}
      throw TrocApiException(message, response.statusCode);
    }
    if (!response.headers['content-type'].toString().startsWith('image/')) throw const TrocApiException('INVALID_PHOTO_RESPONSE', 502);
    return response.bodyBytes;
  }

  Future<void> deleteListingPhoto(String listingId, String photoId) async {
    final token = await _storage.read(key: _tokenKey);
    if (token == null || token.isEmpty) throw const TrocApiException('AUTHENTICATION_REQUIRED', 401);
    final request = http.Request('DELETE', _uri('/api/v1/listings/${Uri.encodeComponent(listingId)}/photos/${Uri.encodeComponent(photoId)}'));
    request.headers.addAll({'accept': 'application/json', 'authorization': 'Bearer $token'});
    final response = await _send(request);
    if (response.statusCode != 204 && (response.statusCode < 200 || response.statusCode >= 300)) {
      final decoded = response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body);
      final message = decoded is Map<String, dynamic> ? (decoded['error'] as String? ?? 'PHOTO_DELETE_FAILED') : 'PHOTO_DELETE_FAILED';
      throw TrocApiException(message, response.statusCode);
    }
  }

  Future<Map<String, dynamic>> createListing({required String listingType, String listingMode = 'EXCHANGE', String? loanServiceDescription, String? wantedTitle, String? wantedDescription, required String title, required String description, required String category, required String city, num? estimatedValue, String status = 'PUBLISHED'}) async {
    final result = await _request('POST', '/api/v1/listings', authenticated: true, body: {
      'listingType': listingType,
      'listingMode': listingMode,
      if (loanServiceDescription != null && loanServiceDescription.trim().isNotEmpty) 'loanServiceDescription': loanServiceDescription.trim(),
      'title': title,
      'description': description,
      if (wantedTitle != null && wantedTitle.trim().isNotEmpty) 'wantedTitle': wantedTitle.trim(),
      if (wantedDescription != null && wantedDescription.trim().isNotEmpty) 'wantedDescription': wantedDescription.trim(),
      'category': category,
      'city': city,
      if (estimatedValue != null) 'estimatedValue': estimatedValue,
      'status': status,
    });
    final listing = result['listing'];
    if (listing is! Map) throw const TrocApiException('INVALID_LISTING_RESPONSE', 502);
    return Map<String, dynamic>.from(listing);
  }

  Future<Map<String, dynamic>> createLoanRequest(String listingId, {required String serviceDescription, required DateTime loanDueAt, required DateTime serviceDueAt}) async {
    final result = await _request('POST', '/api/v1/listings/${Uri.encodeComponent(listingId)}/loan-requests', authenticated: true, body: {
      'serviceDescription': serviceDescription.trim(),
      'loanDueAt': loanDueAt.toUtc().toIso8601String(),
      'serviceDueAt': serviceDueAt.toUtc().toIso8601String(),
    });
    final loan = result['loan'];
    if (loan is! Map) throw const TrocApiException('INVALID_LOAN_RESPONSE', 502);
    return Map<String, dynamic>.from(loan);
  }

  Future<List<dynamic>> myLoans() async {
    final result = await _request('GET', '/api/v1/my/loans', authenticated: true);
    final loans = result['loans'];
    return loans is List ? loans : <dynamic>[];
  }

  Future<Map<String, dynamic>> actOnLoan(String loanId, String action, {String? reason}) async {
    final result = await _request('POST', '/api/v1/loans/${Uri.encodeComponent(loanId)}/actions', authenticated: true, body: {
      'action': action,
      if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
    });
    final loan = result['loan'];
    if (loan is! Map) throw const TrocApiException('INVALID_LOAN_RESPONSE', 502);
    return Map<String, dynamic>.from(loan);
  }

  Future<Map<String, dynamic>> createFreeLoanRequest(String listingId, {required DateTime loanDueAt}) async {
    final result = await _request('POST', '/api/v1/listings/${Uri.encodeComponent(listingId)}/free-loan-requests', authenticated: true, body: {
      'loanDueAt': loanDueAt.toUtc().toIso8601String(),
    });
    final loan = result['loan'];
    if (loan is! Map) throw const TrocApiException('INVALID_FREE_LOAN_RESPONSE', 502);
    return Map<String, dynamic>.from(loan);
  }

  Future<List<dynamic>> myFreeLoans() async {
    final result = await _request('GET', '/api/v1/my/free-loans', authenticated: true);
    final loans = result['loans'];
    return loans is List ? loans : <dynamic>[];
  }

  Future<Map<String, dynamic>> actOnFreeLoan(String loanId, String action, {String? reason}) async {
    final result = await _request('POST', '/api/v1/free-loans/${Uri.encodeComponent(loanId)}/actions', authenticated: true, body: {
      'action': action,
      if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
    });
    final loan = result['loan'];
    if (loan is! Map) throw const TrocApiException('INVALID_FREE_LOAN_RESPONSE', 502);
    return Map<String, dynamic>.from(loan);
  }

  Future<Map<String, dynamic>> createDonationRequest(String listingId) async {
    final result = await _request('POST', '/api/v1/listings/${Uri.encodeComponent(listingId)}/donation-requests', authenticated: true, body: const {});
    final donation = result['donation'];
    if (donation is! Map) throw const TrocApiException('INVALID_DONATION_RESPONSE', 502);
    return Map<String, dynamic>.from(donation);
  }

  Future<List<dynamic>> myDonations() async {
    final result = await _request('GET', '/api/v1/my/donations', authenticated: true);
    final donations = result['donations'];
    return donations is List ? donations : <dynamic>[];
  }

  Future<Map<String, dynamic>> actOnDonation(String donationId, String action, {String? reason}) async {
    final result = await _request('POST', '/api/v1/donations/${Uri.encodeComponent(donationId)}/actions', authenticated: true, body: {
      'action': action,
      if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
    });
    final donation = result['donation'];
    if (donation is! Map) throw const TrocApiException('INVALID_DONATION_RESPONSE', 502);
    return Map<String, dynamic>.from(donation);
  }

  Future<Map<String, dynamic>> createExchange({required List<String> participantIds, required List<Map<String, String>> listings, String? terms}) async {
    final result = await _request('POST', '/api/v1/exchanges', authenticated: true, body: {
      'participantIds': participantIds,
      'listings': listings,
      if (terms != null && terms.trim().isNotEmpty) 'terms': terms.trim(),
    });
    final exchange = result['exchange'];
    if (exchange is! Map) throw const TrocApiException('INVALID_EXCHANGE_RESPONSE', 502);
    return Map<String, dynamic>.from(exchange);
  }

  Future<List<Map<String, dynamic>>> exchangeMessages(String exchangeId, {int limit = 50}) async {
    final query = Uri(queryParameters: {'limit': '$limit'}).query;
    final result = await _request('GET', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/messages?$query', authenticated: true);
    final messages = result['messages'];
    return messages is List ? messages.whereType<Map>().map((item) => Map<String, dynamic>.from(item)).toList() : <Map<String, dynamic>>[];
  }

  Future<Map<String, dynamic>> sendExchangeMessage(String exchangeId, String body) async {
    final result = await _request('POST', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/messages', authenticated: true, body: {'body': body});
    final message = result['message'];
    if (message is! Map) throw const TrocApiException('INVALID_MESSAGE_RESPONSE', 502);
    return Map<String, dynamic>.from(message);
  }

  Future<void> markExchangeMessagesRead(String exchangeId, List<String> messageIds) async {
    if (messageIds.isEmpty) return;
    await _request('POST', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/messages/read', authenticated: true, body: {'messageIds': messageIds});
  }

  Future<Map<String, dynamic>> reviseExchange(String exchangeId, {String? terms, List<Map<String, String>>? listings}) async {
    final result = await _request('PUT', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/revision', authenticated: true, body: {
      'terms': terms?.trim().isEmpty == true ? null : terms?.trim(),
      if (listings != null) 'listings': listings,
    });
    final exchange = result['exchange'];
    if (exchange is! Map) throw const TrocApiException('INVALID_EXCHANGE_RESPONSE', 502);
    return Map<String, dynamic>.from(exchange);
  }

  Future<List<dynamic>> exchangeTermsHistory(String exchangeId) async {
    final result = await _request('GET', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/terms-history', authenticated: true);
    final versions = result['versions'];
    return versions is List ? versions : <dynamic>[];
  }

  Future<Map<String, dynamic>> rejectExchange(String exchangeId) async {
    final result = await _request('POST', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/reject', authenticated: true, body: const {});
    final exchange = result['exchange'];
    if (exchange is! Map) throw const TrocApiException('INVALID_EXCHANGE_RESPONSE', 502);
    return Map<String, dynamic>.from(exchange);
  }

  Future<Map<String, dynamic>> withdrawExchangeReadiness(String exchangeId) async {
    final result = await _request('POST', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/readiness', authenticated: true, body: {'ready': false});
    final exchange = result['exchange'];
    if (exchange is! Map) throw const TrocApiException('INVALID_EXCHANGE_RESPONSE', 502);
    return Map<String, dynamic>.from(exchange);
  }

  Future<Map<String, dynamic>> confirmExchangeReadiness(String exchangeId) async {
    final result = await _request('POST', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/start', authenticated: true, body: const {});
    final exchange = result['exchange'];
    if (exchange is! Map) throw const TrocApiException('INVALID_EXCHANGE_RESPONSE', 502);
    return Map<String, dynamic>.from(exchange);
  }

  Future<Map<String, dynamic>> consentToExchange(String exchangeId) async {
    final result = await _request('POST', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/consent', authenticated: true, body: {'consent': true});
    final exchange = result['exchange'];
    if (exchange is! Map) throw const TrocApiException('INVALID_EXCHANGE_RESPONSE', 502);
    return Map<String, dynamic>.from(exchange);
  }

  Future<Map<String, dynamic>> handOverExchangeListing(String exchangeId, String listingId) async {
    final result = await _request('POST', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/transfers/${Uri.encodeComponent(listingId)}/hand-over', authenticated: true, body: const {});
    final transfer = result['transfer'];
    if (transfer is! Map) throw const TrocApiException('INVALID_TRANSFER_RESPONSE', 502);
    return Map<String, dynamic>.from(transfer);
  }

  Future<Map<String, dynamic>> confirmExchangeListingReceipt(String exchangeId, String listingId, {required bool received, String? reason}) async {
    final result = await _request('POST', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/transfers/${Uri.encodeComponent(listingId)}/receipt', authenticated: true, body: {'received': received, if (reason != null) 'reason': reason});
    final transfer = result['transfer'];
    if (transfer is! Map) throw const TrocApiException('INVALID_TRANSFER_RESPONSE', 502);
    return Map<String, dynamic>.from(transfer);
  }

  Future<Map<String, dynamic>> confirmExchangeCompletion(String exchangeId) async {
    final result = await _request('POST', '/api/v1/exchanges/${Uri.encodeComponent(exchangeId)}/confirm-completion', authenticated: true, body: const {});
    final exchange = result['exchange'];
    if (exchange is! Map) throw const TrocApiException('INVALID_EXCHANGE_RESPONSE', 502);
    return Map<String, dynamic>.from(exchange);
  }

  Future<List<dynamic>> myExchanges() async {
    final result = await _request('GET', '/api/v1/my/exchanges', authenticated: true);
    final value = result['exchanges'];
    return value is List ? value : <dynamic>[];
  }

  Future<void> logout() async {
    try { await _request('POST', '/api/v1/auth/logout', authenticated: true); }
    finally { await _storage.delete(key: _tokenKey); }
  }

  Future<void> dispose() async => _client.close();
}
