import { useState, useEffect } from "react";
import { Link } from "react-router";
import { Maximize2, X, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import { TransformWrapper, TransformComponent, useControls } from "react-zoom-pan-pinch";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$artworkId";

export function meta({ data }: Route.MetaArgs) {
  const title = data?.artwork?.title || "Artwork";
  return [{ title: `${title} - museo.` }];
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  // First get the artwork with collection info
  const { data: artwork, error } = await supabase
    .from("artworks")
    .select(`
      *,
      collection:collections(
        id,
        title,
        creator_id,
        collection_invites(user_id, accepted_at)
      )
    `)
    .eq("id", params.artworkId)
    .single();

  // Get contributor profile separately since there's no direct FK from artworks to profiles
  let contributor = null;
  if (artwork?.contributor_id) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("name, email")
      .eq("id", artwork.contributor_id)
      .single();
    contributor = profile;
  }

  if (error || !artwork) {
    console.error("Artwork load error:", error, "artworkId:", params.artworkId);
    throw new Response("Artwork not found", { status: 404 });
  }

  // Check access - user must be owner or invited to the collection
  const collection = artwork.collection as any;
  const isCollectionOwner = collection?.creator_id === user.id;
  const isInvited = collection?.collection_invites?.some(
    (i: any) => i.user_id === user.id && i.accepted_at
  );
  const isContributor = artwork.contributor_id === user.id;

  if (!isCollectionOwner && !isInvited && !isContributor) {
    throw new Response("Access denied", { status: 403 });
  }

  return {
    artwork,
    collection,
    contributor,
    isContributor,
    userId: user.id,
  };
}

function ZoomControls() {
  const { zoomIn, zoomOut, resetTransform } = useControls();
  return (
    <div className="absolute bottom-20 sm:bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 sm:gap-2 bg-black/80 backdrop-blur-sm rounded-full px-2 sm:px-3 py-1.5 sm:py-2 border border-white/20 shadow-lg z-10">
      <button
        onClick={() => zoomOut()}
        className="p-2.5 sm:p-2 rounded-full hover:bg-white/20 transition-colors text-white"
        aria-label="Zoom out"
      >
        <ZoomOut className="w-5 h-5" />
      </button>
      <button
        onClick={() => resetTransform()}
        className="p-2.5 sm:p-2 rounded-full hover:bg-white/20 transition-colors text-white"
        aria-label="Reset zoom"
      >
        <RotateCcw className="w-5 h-5" />
      </button>
      <button
        onClick={() => zoomIn()}
        className="p-2.5 sm:p-2 rounded-full hover:bg-white/20 transition-colors text-white"
        aria-label="Zoom in"
      >
        <ZoomIn className="w-5 h-5" />
      </button>
    </div>
  );
}

function ImageViewer({
  src,
  alt,
  onClose
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 bg-black">
      <button
        onClick={onClose}
        className="absolute top-4 right-4 z-10 p-2.5 sm:p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors text-white"
        aria-label="Close viewer"
      >
        <X className="w-6 h-6" />
      </button>

      <TransformWrapper
        initialScale={1}
        minScale={0.5}
        maxScale={5}
        centerOnInit
        wheel={{ step: 0.1 }}
        doubleClick={{ mode: "toggle", step: 2 }}
        pinch={{ step: 5 }}
      >
        <ZoomControls />
        <TransformComponent
          wrapperClass="!w-full !h-full"
          contentClass="!w-full !h-full flex items-center justify-center"
        >
          <img
            src={src}
            alt={alt}
            className="max-w-full max-h-full object-contain select-none"
            draggable={false}
          />
        </TransformComponent>
      </TransformWrapper>

      <div className="absolute bottom-4 left-4 right-4 sm:left-auto sm:right-4 text-center sm:text-right text-xs sm:text-sm text-white/50">
        <span className="hidden sm:inline">Scroll to zoom, drag to pan, double-click to toggle</span>
        <span className="sm:hidden">Pinch to zoom, drag to pan, double-tap to toggle</span>
      </div>
    </div>
  );
}

export default function ArtworkDetail({ loaderData }: Route.ComponentProps) {
  const { artwork, collection, contributor, isContributor } = loaderData;
  const [isViewerOpen, setIsViewerOpen] = useState(false);

  return (
    <Layout
      rightContent={
        <Button variant="ghost" asChild>
          <Link to={`/collections/${collection.id}`} viewTransition>
            Back to Collection
          </Link>
        </Button>
      }
    >
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
          {/* Image */}
          <div className="relative">
            <div className="sticky top-8">
              <div className="bg-card rounded border border-border overflow-hidden relative group">
                <img
                  src={artwork.image_data}
                  alt={artwork.title}
                  className="w-full h-auto cursor-pointer"
                  style={{ viewTransitionName: `artwork-image-${artwork.id}` }}
                  onClick={() => setIsViewerOpen(true)}
                />
                <button
                  onClick={() => setIsViewerOpen(true)}
                  className="absolute bottom-3 right-3 p-2 rounded-full bg-background/80 backdrop-blur-sm border border-border opacity-0 group-hover:opacity-100 transition-opacity hover:bg-background"
                  aria-label="View full size"
                >
                  <Maximize2 className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>

          {/* Details */}
          <div className="space-y-6">
            <div>
              <div className="flex items-start justify-between gap-4 mb-2">
                <h1 className="font-serif text-3xl font-semibold text-foreground">
                  {artwork.title}
                </h1>
                {isContributor && (
                  <Badge variant="secondary">Your submission</Badge>
                )}
              </div>
              {artwork.artist_name && (
                <p className="text-lg text-muted-foreground">
                  by {artwork.artist_name}
                </p>
              )}
            </div>

            {artwork.description && (
              <div className="prose prose-sm max-w-none">
                <p className="text-foreground whitespace-pre-wrap">
                  {artwork.description}
                </p>
              </div>
            )}

            <div className="pt-4 border-t border-border space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Collection</span>
                <Link
                  to={`/collections/${collection.id}`}
                  viewTransition
                  className="font-medium hover:text-primary transition-colors"
                >
                  {collection.title || "Untitled Collection"}
                </Link>
              </div>

              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Contributed by</span>
                <span className="font-medium">
                  {contributor?.name || contributor?.email || "Unknown"}
                </span>
              </div>

              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Added</span>
                <span className="font-medium">
                  {new Date(artwork.created_at).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </span>
              </div>

              {artwork.source_url && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Source</span>
                  <a
                    href={artwork.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium hover:text-primary transition-colors truncate max-w-[200px]"
                  >
                    {(() => {
                      try {
                        return new URL(artwork.source_url).hostname;
                      } catch {
                        return "External link";
                      }
                    })()}
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {isViewerOpen && (
        <ImageViewer
          src={artwork.image_data}
          alt={artwork.title}
          onClose={() => setIsViewerOpen(false)}
        />
      )}
    </Layout>
  );
}
