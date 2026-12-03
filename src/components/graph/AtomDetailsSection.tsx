import React from "react";
import { useEffect, useState } from "react";
import { fetchAtomDetails, type AtomDetails } from "../../api/fetchAtomDetails";
import { ipfsToHttpUrl } from "../../utils/pinata";
import SafeImage from "../SafeImage";
import { getAtomVerificationStatus } from "../../config/verifiedAtoms";
import verifiedIcon from "../../assets/img/verified.svg";
import communityIcon from "../../assets/img/community.svg";
import customProfilIcon from "../../assets/img/customProfil.svg";
import styles from "./AtomDetailsSection.module.css";
import { DecorationOverlay } from "../../missions/global/cosmetics/components/DecorationOverlay";
import { BannerDecorationOverlay } from "../../missions/global/cosmetics/components/BannerDecorationOverlay";
import type { CosmeticItem } from "../../missions/global/cosmetics/cosmeticsLoadoutApi";

interface AtomDetailsSectionProps {
  atomDetails: any;
  connections: {
    follows: any[];
    followers: any[];
    followingCount?: number;
    followersCount?: number;
  };
  walletAddress?: string;
  showDescription?: boolean;
  placeholderElement?: React.ReactNode;
  actionElement?: React.ReactNode;
  cosmeticBadge?: { image_url: string; name: string; description: string } | null;
  // Player-profile cosmetics (banner + avatar decoration) — only passed by
  // ProfileContent/OtherPlayerProfileContent in RightPanel.tsx, never by the
  // generic AtomContent, so a non-player atom renders none of this (same
  // presence-gates-visibility convention already used by cosmeticBadge).
  banner?: CosmeticItem | null;
  // Transparent overlay drawn over the banner image (undefined/null = nothing is rendered).
  bannerDecoration?: CosmeticItem | null;
  decoration?: CosmeticItem | null;
  defaultBannerUrl?: string;
  reducedMotion?: boolean;
  // Opens the cosmetics library picker — only passed for the connected
  // player's own profile (ProfileContent), never for a viewed player.
  onOpenLibrary?: () => void;
}

const CosmeticBadgeDisplay: React.FC<{
  badge: { image_url: string; name: string; description: string };
}> = ({ badge }) => {
  const [showTooltip, setShowTooltip] = useState(false);
  const [showModal, setShowModal] = useState(false);

  return (
    <>
      <div
        className={styles.cosmeticBadgeWrapper}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onClick={() => setShowModal(true)}
      >
        
        <SafeImage src={badge.image_url} alt={badge.name} className={styles.cosmeticBadge} />
        {showTooltip && (
          <div className={`${styles.tooltip} ${styles.tooltipWide}`}>
            <strong>{badge.name}</strong>
            <div>{badge.description}</div>
            <div className={styles.tooltipArrow} />
          </div>
        )}
      </div>
      {showModal && (
        <div className={styles.cosmeticModalOverlay} onClick={() => setShowModal(false)}>
          <div className={styles.cosmeticModalContent} onClick={(e) => e.stopPropagation()}>
            <SafeImage src={badge.image_url} alt={badge.name} className={styles.cosmeticModalImage} />
            <p className={styles.cosmeticModalName}>{badge.name}</p>
            <p className={styles.cosmeticModalDescription}>{badge.description}</p>
            <button type="button" className={styles.cosmeticModalClose} onClick={() => setShowModal(false)}>
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};

const AtomDetailsSection: React.FC<AtomDetailsSectionProps> = ({
  atomDetails,
  connections,
  walletAddress,
  showDescription = true,
  placeholderElement,
  actionElement,
  cosmeticBadge,
  banner,
  bannerDecoration,
  decoration,
  defaultBannerUrl,
  reducedMotion,
  onOpenLibrary,
}) => {
  const [ipfsMetadata, setIpfsMetadata] = useState<any>(null);
  const [showTooltip, setShowTooltip] = useState<string | null>(null);

  if (!atomDetails) return null;

  // Fetch IPFS metadata si data est une URL IPFS
  useEffect(() => {
    const fetchIpfsData = async () => {
      if (atomDetails.data && (atomDetails.data.startsWith('ipfs://') || atomDetails.data.startsWith('http'))) {
        try {
          console.log("Fetching IPFS metadata from:", atomDetails.data);
          
          // Liste de gateways IPFS à essayer en cas d'échec
          const gateways = [
            ipfsToHttpUrl(atomDetails.data), // Gateway configurée (Pinata)
            `https://ipfs.io/ipfs/${atomDetails.data.replace('ipfs://', '')}`, // Gateway publique IPFS
            `https://cloudflare-ipfs.com/ipfs/${atomDetails.data.replace('ipfs://', '')}`, // Cloudflare
          ];
          
          let metadata = null;
          let lastError = null;
          
          // Essayer chaque gateway jusqu'à ce qu'une fonctionne
          for (const url of gateways) {
            try {
              console.log("Trying gateway:", url);
              const response = await fetch(url);
              if (response.ok) {
                metadata = await response.json();
                console.log("IPFS metadata loaded from:", url, metadata);
                setIpfsMetadata(metadata);
                return;
              } else {
                console.warn(`Gateway returned status ${response.status}:`, url);
              }
            } catch (error) {
              console.warn("Gateway failed:", url, error);
              lastError = error;
            }
          }
          
          // Si toutes les gateways ont échoué
          if (!metadata) {
            console.error("All IPFS gateways failed. Last error:", lastError);
          }
        } catch (error) {
          console.error("Error fetching IPFS metadata:", error);
        }
      }
    };

    fetchIpfsData();
  }, [atomDetails.data]);


  // Extraire la description depuis plusieurs sources possibles
  let description = "No description available";
  
  // 1. Essayer d'abord depuis value (GraphQL)
  if (atomDetails.value?.thing?.description) {
    description = atomDetails.value.thing.description;
  } else if (atomDetails.value?.person?.description) {
    description = atomDetails.value.person.description;
  } else if (atomDetails.value?.organization?.description) {
    description = atomDetails.value.organization.description;
  } else if (atomDetails.value?.book?.description) {
    description = atomDetails.value.book.description;
  } 
  // 2. Essayer depuis IPFS metadata
  else if (ipfsMetadata?.description) {
    description = ipfsMetadata.description;
  }
  // 3. Essayer depuis data (JSON string)
  else if (atomDetails.data) {
    try {
      // Vérifier que ce n'est pas une URL IPFS ou HTTP avant de parser
      if (!atomDetails.data.startsWith('ipfs://') && !atomDetails.data.startsWith('http://') && !atomDetails.data.startsWith('https://')) {
        const parsedData = JSON.parse(atomDetails.data);
        if (parsedData.description) {
          description = parsedData.description;
        }
      }
    } catch (e) {
      console.error("Error parsing atomDetails.data:", e);
    }
  }
  // 4. Fallback direct
  else if (atomDetails.description) {
    description = atomDetails.description;
  }

  console.log("Final description:", description);

  // Préparer l'URL d'image (support IPFS + metadata IPFS)
  const rawImageUrl = ipfsMetadata?.image || atomDetails.image;
  
  // Si l'image est une URL IPFS, créer plusieurs fallbacks avec différentes gateways
  let imageUrl: string | undefined;
  let imageFallbacks: string[] = [];
  
  if (rawImageUrl) {
    // ipfsToHttpUrl handles both ipfs:// conversion and Discord proxying
    imageUrl = ipfsToHttpUrl(rawImageUrl);
    imageFallbacks = [];
  }

  // Extraire la description selon le type d'atom
  const getDescription = () => {
    if (!atomDetails.value) return "No description available";
    
    const value = atomDetails.value;
    return (
      value.person?.description ||
      value.organization?.description ||
      value.thing?.description ||
      value.book?.description ||
      value.name || // Fallback sur le nom
      "No description available"
    );
  };

  return (
    <>
      {/* Atom header */}
      <div className={styles.header}>
        {/* Vérification de l'atome */}
        {(() => {
          const verification = getAtomVerificationStatus(atomDetails.term_id);
          
          return (
            <div className={styles.headerContent}>

               <div className={styles.profileBann}>
                 {(banner || defaultBannerUrl) && (
                   <SafeImage
                     src={
                       banner
                         ? reducedMotion
                           ? banner.src_static
                           : banner.src
                         : defaultBannerUrl
                     }
                     fallbackSrc={defaultBannerUrl}
                     showPlaceholder={false}
                     alt={banner?.name ?? "Profile banner"}
                     style={{ width: "100%", height: "100%", objectFit: "cover" }}
                   />
                 )}
                 {/* Covers the banner and runs below it (CSS); before the customize button and the profile picture so those stay on top. */}
                 <BannerDecorationOverlay
                   decoration={bannerDecoration}
                   reducedMotion={!!reducedMotion}
                   className={styles.bannerDecoration}
                 />
                 {onOpenLibrary && (
                   <button
                     type="button"
                     className={styles.profileBannCustomizeBtn}
                     onClick={onOpenLibrary}
                     aria-label="Customize profile"
                     title="Customize profile"
                   >
                     <img src={customProfilIcon} alt="" className={styles.profileBannCustomizeIcon} />
                   </button>
                 )}
          </div>

              {verification.status === "verified" ? (
                
                // ─── ATOME VÉRIFIÉ ─────────────────────────────────────
                <div className={styles.rowFlex}>
                  
                  {/* Image à gauche */}
                  <div className={styles.imageContainer}>
                    <SafeImage
                      src={imageUrl as string}
                      fallbackSources={imageFallbacks}
                      alt={atomDetails.label || "Atom image"}
                      style={{width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center" }}
                      placeholderText={atomDetails.emoji || "?"}
                      placeholderElement={placeholderElement}
                      showPlaceholder={true}
                    />
                   
                    <DecorationOverlay decoration={decoration} reducedMotion={!!reducedMotion} className={styles.dynamicDecorationImage} />
                  </div>
<div className={styles.rightColumnWrapper}>
                  {/* Colonne droite: nom + badge + description */}
                  <div className={styles.rightColumn}>
                
                    <div className={styles.nameRow}>
                      <div className={styles.atomName}>
                        <span className={styles.labelName}>
                          {String(atomDetails.label ?? "Not defined")}
                          {cosmeticBadge && <CosmeticBadgeDisplay badge={cosmeticBadge} />}
                        </span>
                        {(connections.followingCount != null || connections.followersCount != null) && (
  <div className={styles.followStats}>
  <span className={styles.wrapperFollow}>
    <strong>{connections.followingCount}</strong> <span className={styles.followingLabel}>Following</span>
  </span>
  <span className={styles.wrapperFollow}>
    <strong>{connections.followersCount}</strong> <span className={styles.followersLabel}>Followers</span>
  </span>
</div>
)}
                      </div>

                  

                      {/* Badge verified avec tooltip */}
                      <div
                        className={styles.badgeWrapper}
                        onMouseEnter={() => setShowTooltip('verified')}
                        onMouseLeave={() => setShowTooltip(null)}
                      >
                        <img
                          src={verifiedIcon}
                          alt="Verified"
                          className={styles.badgeIcon}
                        />
                        {showTooltip === 'verified' && (
                          <div className={styles.tooltip}>
                            Verified by studio : This atom is approved by the rights holder.
                            <div className={styles.tooltipArrow} />
                          </div>
                        )}
                      </div>
                      {actionElement}
                    </div>
                    {showDescription && (
                      <div className={styles.descriptionScroll}>
                        <p className={styles.descriptionText}>{description}</p>
                      </div>
                    )}
                  </div>
                
</div>
                </div>
              ) : verification.status === "not-verified" ? (
                // ─── ATOME NON VÉRIFIÉ ─────────────────────────────────
                <div className={styles.rowFlex}>
                  {/* Nom + badge + description (sans image) */}
                  <div className={styles.rightColumn}>
                    <div className={styles.nameRow}>
                      <div className={styles.atomName}>
                        <span className={styles.labelName}>
                          {String(atomDetails.label ?? "Not defined")}
                          {cosmeticBadge && <CosmeticBadgeDisplay badge={cosmeticBadge} />}
                        </span>
                        {(connections.followingCount != null || connections.followersCount != null) && (
  <div className={styles.followStats}>
  <span className={styles.wrapperFollow}>
    <strong>{connections.followingCount}</strong> <span className={styles.followingLabel}>Following</span>
  </span>
  <span className={styles.wrapperFollow}>
    <strong>{connections.followersCount}</strong> <span className={styles.followersLabel}>Followers</span>
  </span>
</div>
)}
                      </div>

                   

                      {/* Badge community avec tooltip */}
                      <div
                        className={styles.badgeWrapper}
                        onMouseEnter={() => setShowTooltip('community')}
                        onMouseLeave={() => setShowTooltip(null)}
                      >
                        <img
                          src={communityIcon}
                          alt="Community"
                          className={styles.badgeIcon}
                        />
                        {showTooltip === 'community' && (
                          <div className={`${styles.tooltip} ${styles.tooltipWide}`}>
                            Community created : This atom is community-created and has not been reviewed or approved by the rights holder.
                            <div className={styles.tooltipArrow} />
                          </div>
                        )}
                      </div>
                      {actionElement}
                    </div>

                    {showDescription && (
                      <div className={styles.descriptionScroll}>
                        <p className={styles.descriptionText}>{description}</p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                // ─── COMPORTEMENT PAR DÉFAUT (NORMAL) ──────────────────
                <div className={styles.rowFlex}>
                  {/* Image à gauche */}
                  <div className={styles.imageContainer}>
                    <SafeImage
                      src={imageUrl as string}
                      fallbackSources={imageFallbacks}
                      alt={atomDetails.label || "Atom image"}
                      style={{width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%", display: "block" }}
                      placeholderText={atomDetails.emoji || "?"}
                      placeholderElement={placeholderElement}
                      showPlaceholder={true}
                    />
                    <DecorationOverlay decoration={decoration} reducedMotion={!!reducedMotion} className={styles.dynamicDecorationImage} />
                  </div>

                  {/* Colonne droite: nom + description */}
                  <div className={styles.rightColumn}>
                    <div className={styles.nameRow}>
                      <div className={styles.atomNameAccent}>
                        <span className={styles.labelName}>
                          {String(atomDetails.label ?? "Not defined")}
                          {cosmeticBadge && <CosmeticBadgeDisplay badge={cosmeticBadge} />}
                        </span>
                        {(connections.followingCount != null || connections.followersCount != null) && (
  <div className={styles.followStats}>
  <span className={styles.wrapperFollow}>
    <strong>{connections.followingCount}</strong> <span className={styles.followingLabel}>Following</span>
  </span>
  <span className={styles.wrapperFollow}>
    <strong>{connections.followersCount}</strong> <span className={styles.followersLabel}>Followers</span>
  </span>
</div>
)}
                      </div>
                     
                      {actionElement}
                    </div>
                    {showDescription && (
                      <div className={styles.descriptionScroll}>
                        <p className={styles.descriptionText}>{description}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

      </div>
    </>
  );
};

export default AtomDetailsSection;
