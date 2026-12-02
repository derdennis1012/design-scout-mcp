# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project aims to follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) once it reaches 1.0.

## [Unreleased]

## [0.1.0] - 2026-12-02

### Added

- MCP server with the tools `list_sources`, `search_inspiration`, `search_components`, `search_images`,
  `track_image_use`, `get_item`, `arena_channel_contents`, `dribbble_search_link` and `dribbble_my_shots`.
- Adapters: Unsplash, Refero (remote MCP), Siteinspire (remote MCP), Are.na, Land-book (opt-in),
  The Component Gallery, Material Design 3, Dribbble (link and own shots). One Page Love is listed as
  unavailable until its API is documented; Mobbin is listed with setup instructions for its own MCP.
- robots.txt evaluation, per-host throttling, honest user agent and a three-minute in-memory response cache.
