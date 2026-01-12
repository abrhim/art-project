import { useState, useEffect } from "react";
import { Link, Form, redirect, useNavigation, useFetcher } from "react-router";
import { Maximize2, X, ZoomIn, ZoomOut, RotateCcw, Pencil, Trash2, ChevronDown, ChevronUp, ScanSearch } from "lucide-react";
import { TransformWrapper, TransformComponent, useControls } from "react-zoom-pan-pinch";
import { toast } from "sonner";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Layout } from "~/components/layout";
import { requireUser } from "~/lib/auth.server";
import { createServerClient } from "~/lib/supabase.server";
import type { Route } from "./+types/$artworkId";

// Type for color palette
interface ColorPalette {
  temperature?: string | null;
  saturation?: string | null;
  brightness?: string | null;
  dominantColors?: string[];
}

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
    isCollectionOwner,
    userId: user.id,
  };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);
  const { supabase } = createServerClient(request);

  const formData = await request.formData();
  const intent = formData.get("intent") as string;

  // Get artwork to check permissions
  const { data: artwork } = await supabase
    .from("artworks")
    .select(`
      *,
      collection:collections(id, creator_id)
    `)
    .eq("id", params.artworkId)
    .single();

  if (!artwork) {
    return { error: "Artwork not found" };
  }

  const isContributor = artwork.contributor_id === user.id;
  const isCollectionOwner = (artwork.collection as any)?.creator_id === user.id;

  // Only contributor or collection owner can modify
  if (!isContributor && !isCollectionOwner) {
    return { error: "Access denied" };
  }

  if (intent === "delete") {
    const { error } = await supabase
      .from("artworks")
      .delete()
      .eq("id", params.artworkId);

    if (error) {
      console.error("Delete error:", error);
      return { error: "Failed to delete artwork" };
    }

    return redirect(`/collections/${(artwork.collection as any).id}`);
  }

  if (intent === "analyze") {
    // Call the analyze-artwork API endpoint
    const baseUrl = new URL(request.url).origin;
    const analyzeResponse = await fetch(`${baseUrl}/api/analyze-artwork`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageData: artwork.image_data }),
    });

    if (!analyzeResponse.ok) {
      const errorData = await analyzeResponse.json();
      return { error: errorData.error || "Failed to analyze artwork" };
    }

    const analysis = await analyzeResponse.json();

    // Update artwork with analysis results
    const updateData: Record<string, unknown> = {
      metadata_analyzed: true,
    };

    // Update identification fields if AI identified the artwork
    if (analysis.identified) {
      if (analysis.title) updateData.title = analysis.title;
      if (analysis.artistName) updateData.artist_name = analysis.artistName;
      if (analysis.description) updateData.description = analysis.description;
      if (analysis.yearCreated) updateData.year_created = analysis.yearCreated;
    }

    // Update metadata fields
    if (analysis.metadata) {
      const meta = analysis.metadata;
      if (meta.artMovement) updateData.art_movement = meta.artMovement;
      if (meta.timePeriod) updateData.time_period = meta.timePeriod;
      if (meta.genre) updateData.genre = meta.genre;
      if (meta.subjectTags) updateData.subject_tags = meta.subjectTags;
      if (meta.colorPalette) updateData.color_palette = meta.colorPalette;
      if (meta.complexity) updateData.complexity = meta.complexity;
      if (meta.representationalLevel) updateData.representational_level = meta.representationalLevel;
      if (meta.mood) updateData.mood = meta.mood;
      if (meta.medium) updateData.medium = meta.medium;
      if (meta.brushwork) updateData.brushwork = meta.brushwork;
    }

    const { error: updateError } = await supabase
      .from("artworks")
      .update(updateData)
      .eq("id", params.artworkId);

    if (updateError) {
      console.error("Update error:", updateError);
      return { error: "Failed to save analysis results" };
    }

    return { success: true, analyzed: true };
  }

  return { error: "Unknown action" };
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

export default function ArtworkDetail({ loaderData, actionData }: Route.ComponentProps) {
  const { artwork, collection, contributor, isContributor, isCollectionOwner } = loaderData;
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [showMetadata, setShowMetadata] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const navigation = useNavigation();
  const analyzeFetcher = useFetcher();
  const isDeleting = navigation.state === "submitting" && navigation.formData?.get("intent") === "delete";
  const isAnalyzing = analyzeFetcher.state === "submitting";

  const canModify = isContributor || isCollectionOwner;
  const hasMetadata = artwork.metadata_analyzed || artwork.genre || artwork.art_movement?.length > 0;
  const colorPalette = artwork.color_palette as ColorPalette | null;

  // Get error/success from both action and fetcher
  const analyzeError = analyzeFetcher.data?.error;
  const analyzeSuccess = analyzeFetcher.data?.analyzed;

  // Show toast when analysis completes
  useEffect(() => {
    if (analyzeSuccess) {
      toast.success("Visual metadata extracted successfully.");
    }
  }, [analyzeSuccess]);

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

              {artwork.year_created && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Year Created</span>
                  <span className="font-medium">{artwork.year_created}</span>
                </div>
              )}

              {artwork.medium && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Medium</span>
                  <span className="font-medium">{artwork.medium}</span>
                </div>
              )}
            </div>

            {/* Visual Analysis Metadata */}
            {hasMetadata && (
              <div className="pt-4 border-t border-border space-y-3">
                <button
                  type="button"
                  onClick={() => setShowMetadata(!showMetadata)}
                  className="flex items-center justify-between w-full text-sm group"
                >
                  <span className="text-muted-foreground group-hover:text-foreground transition-colors">
                    Visual Analysis
                  </span>
                  <span className="font-medium flex items-center gap-1 text-muted-foreground group-hover:text-foreground transition-colors">
                    {showMetadata ? "Hide" : "Show"}
                    {showMetadata ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {showMetadata && (
                  <div className="space-y-3">
                    {artwork.genre && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Genre</span>
                        <span className="font-medium">{artwork.genre}</span>
                      </div>
                    )}

                    {artwork.time_period && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Period</span>
                        <span className="font-medium">{artwork.time_period}</span>
                      </div>
                    )}

                    {artwork.art_movement && artwork.art_movement.length > 0 && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Movement</span>
                        <span className="font-medium text-right">
                          {artwork.art_movement.join(", ")}
                        </span>
                      </div>
                    )}

                    {artwork.complexity && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Complexity</span>
                        <span className="font-medium capitalize">{artwork.complexity}</span>
                      </div>
                    )}

                    {artwork.representational_level && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Style</span>
                        <span className="font-medium capitalize">{artwork.representational_level}</span>
                      </div>
                    )}

                    {artwork.brushwork && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Brushwork</span>
                        <span className="font-medium capitalize">{artwork.brushwork}</span>
                      </div>
                    )}

                    {colorPalette?.temperature && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Color Temperature</span>
                        <span className="font-medium capitalize">{colorPalette.temperature}</span>
                      </div>
                    )}

                    {colorPalette?.saturation && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Saturation</span>
                        <span className="font-medium capitalize">{colorPalette.saturation}</span>
                      </div>
                    )}

                    {colorPalette?.brightness && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Brightness</span>
                        <span className="font-medium capitalize">{colorPalette.brightness}</span>
                      </div>
                    )}

                    {colorPalette?.dominantColors && colorPalette.dominantColors.length > 0 && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Dominant Colors</span>
                        <span className="font-medium text-right">
                          {colorPalette.dominantColors.join(", ")}
                        </span>
                      </div>
                    )}

                    {artwork.mood && artwork.mood.length > 0 && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Mood</span>
                        <span className="font-medium capitalize text-right">
                          {artwork.mood.join(", ")}
                        </span>
                      </div>
                    )}

                    {artwork.subject_tags && artwork.subject_tags.length > 0 && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Subjects</span>
                        <span className="font-medium text-right max-w-[200px] truncate" title={artwork.subject_tags.join(", ")}>
                          {artwork.subject_tags.slice(0, 4).join(", ")}
                          {artwork.subject_tags.length > 4 && ` +${artwork.subject_tags.length - 4}`}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons */}
            {canModify && (
              <div className="mt-6 pt-4 border-t border-border">
                {actionData?.error && (
                  <div className="mb-4 bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
                    {actionData.error}
                  </div>
                )}

                {analyzeError && (
                  <div className="mb-4 bg-destructive/10 text-destructive text-sm p-3 rounded border border-destructive/20">
                    {analyzeError}
                  </div>
                )}

                <div className="flex flex-col gap-3">
                  {/* Extract Visual Metadata button - only show when no metadata exists */}
                  {!hasMetadata && (
                    <analyzeFetcher.Form method="post">
                      <input type="hidden" name="intent" value="analyze" />
                      <Button
                        type="submit"
                        variant="outline"
                        className="w-full"
                        disabled={isAnalyzing}
                      >
                        <ScanSearch className="w-4 h-4 mr-2" />
                        {isAnalyzing ? "Extracting..." : "Extract Visual Metadata"}
                      </Button>
                    </analyzeFetcher.Form>
                  )}

                  <div className="flex gap-3">
                    <Button variant="outline" asChild className="flex-1">
                      <Link to={`/artwork/${artwork.id}/edit`}>
                        <Pencil className="w-4 h-4 mr-2" />
                        Edit
                      </Link>
                    </Button>

                    {showDeleteConfirm ? (
                      <div className="flex-1 flex gap-2">
                        <Form method="post" className="flex-1">
                          <input type="hidden" name="intent" value="delete" />
                          <Button
                            type="submit"
                            variant="destructive"
                            className="w-full"
                            disabled={isDeleting}
                          >
                            {isDeleting ? "Deleting..." : "Confirm Delete"}
                          </Button>
                        </Form>
                        <Button
                          variant="outline"
                          onClick={() => setShowDeleteConfirm(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="outline"
                        className="flex-1 text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => setShowDeleteConfirm(true)}
                      >
                        <Trash2 className="w-4 h-4 mr-2" />
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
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
