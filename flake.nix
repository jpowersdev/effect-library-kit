{
  description = "effect-library-kit: shared tooling, configs, JSDoc checker, and agent conventions for Effect libraries (elk)";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-darwin" ];
      forAll = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      packages = forAll (pkgs:
        let
          elk = pkgs.stdenv.mkDerivation (finalAttrs: {
            pname = "effect-library-kit";
            version = (builtins.fromJSON (builtins.readFile ./package.json)).version;
            src = ./.;

            pnpmDeps = pkgs.fetchPnpmDeps {
              inherit (finalAttrs) pname version src;
              pnpm = pkgs.pnpm;
              fetcherVersion = 4;
              hash = "sha256-LQYxQ7RJ8X+oOeat/25joanVuAdOjxsPBG+iUknyVPY=";
            };

            nativeBuildInputs = [
              pkgs.nodejs_24
              pkgs.pnpm
              pkgs.pnpmConfigHook
              pkgs.makeWrapper
            ];

            buildPhase = ''
              runHook preBuild
              pnpm exec tsc -p tsconfig.build.json
              runHook postBuild
            '';

            installPhase = ''
              runHook preInstall
              mkdir -p $out/lib/effect-library-kit $out/bin
              cp -r bin dist skills templates dprint.json tsconfig.base.json package.json node_modules $out/lib/effect-library-kit/
              makeWrapper ${pkgs.nodejs_24}/bin/node $out/bin/elk \
                --add-flags "$out/lib/effect-library-kit/bin/elk.mjs"
              runHook postInstall
            '';

            meta = {
              description = "Shared tooling and agent conventions CLI for Effect libraries";
              mainProgram = "elk";
            };
          });
        in
        {
          default = elk;
          inherit elk;
        });

      devShells = forAll (pkgs: {
        default = pkgs.mkShell {
          packages = [
            pkgs.nodejs_24
            pkgs.pnpm
          ];
        };
      });
    };
}
