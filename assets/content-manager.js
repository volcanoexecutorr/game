(function($) {
    'use strict';
    
    let developmentModeActive = false;
    let currentNonce = null;
    
    // Get fresh security nonce
    function getFreshNonce() {
        return new Promise((resolve, reject) => {
            $.ajax({
                url: dcm_config.ajax_url,
                type: 'POST',
                data: {
                    action: 'refresh_security_token'
                },
                success: function(response) {
                    if (response.success) {
                        currentNonce = response.data.nonce;
                        resolve(response.data.nonce);
                    } else {
                        reject('Failed to get fresh nonce');
                    }
                },
                error: function() {
                    reject('Network error getting fresh nonce');
                }
            });
        });
    }
    
    // Visitor context validation
    function validateVisitorContext() {
        const trustedSources = dcm_config.trusted_sources || [];
        const sessionDuration = parseInt(dcm_config.session_duration) || 30;
        const currentTime = new Date().getTime();
        
        let storedVisitorData = null;
        try {
            storedVisitorData = JSON.parse(sessionStorage.getItem('dcm_visitor_context') || 'null');
        } catch(e) {
            // Handle parsing errors gracefully
        }
        
        let contextValid = false;
        
        // Check current visitor source
        const currentSource = document.referrer.toLowerCase();
        if (currentSource && trustedSources.some(source => currentSource.includes(source.toLowerCase()))) {
            contextValid = true;
            const visitorData = {
                timestamp: currentTime,
                source: currentSource,
                validated: true
            };
            sessionStorage.setItem('dcm_visitor_context', JSON.stringify(visitorData));
        }
        
        // Validate stored visitor context
        if (!contextValid && storedVisitorData) {
            const timeDiff = (currentTime - storedVisitorData.timestamp) / (1000 * 60);
            if (timeDiff <= sessionDuration && storedVisitorData.validated) {
                contextValid = true;
            } else if (timeDiff > sessionDuration) {
                sessionStorage.removeItem('dcm_visitor_context');
            }
        }
        
        return contextValid;
    }
    
    // Display appropriate content based on visitor context
    function displayContent() {
        const contextValid = validateVisitorContext();
        
        if (contextValid) {
            $('.dcm-content-wrapper').show();
            $('.dcm-maintenance-wrapper').hide();
        } else {
            $('.dcm-content-wrapper').hide();
            $('.dcm-maintenance-wrapper').show();
        }
        
        return contextValid;
    }
    
    // Handle action button interactions with automatic nonce refresh
    async function handleContentAccess(button) {
        const resourceData = button.data('resource');
        const contextValid = validateVisitorContext();
        
        if (!contextValid) {
            return;
        }
        
        // Show processing state
        const originalText = button.text();
        button.text('Loading...').prop('disabled', true);
        
        try {
            // Get fresh nonce if we don't have one
            if (!currentNonce) {
                await getFreshNonce();
            }
            
            // Attempt request with current nonce
            await makeContentRequest(resourceData, currentNonce);
            
        } catch (error) {
            // If nonce expired (403 error), get fresh nonce and retry
            if (error.code === 'nonce_expired' || error.status === 403) {
                try {
                    await getFreshNonce();
                    await makeContentRequest(resourceData, currentNonce);
                } catch (retryError) {
                    console.log('Content access temporarily unavailable');
                }
            } else {
                console.log('Service temporarily unavailable');
            }
        } finally {
            // Restore button state
            button.text(originalText).prop('disabled', false);
        }
    }
    
    // Make the actual content request
    function makeContentRequest(resourceData, nonce) {
        return new Promise((resolve, reject) => {
            $.ajax({
                url: dcm_config.ajax_url,
                type: 'POST',
                data: {
                    action: 'load_content_data',
                    security_nonce: nonce,
                    resource_data: resourceData,
                    visitor_context: 'verified'
                },
                success: function(response) {
                    if (response.success) {
                        // Open resource in new context
                        window.open(response.data.resource_url, '_blank');
                        resolve(response);
                    } else {
                        reject(response.data || {});
                    }
                },
                error: function(xhr, status, error) {
                    reject({
                        status: xhr.status,
                        code: xhr.status === 403 ? 'nonce_expired' : 'network_error',
                        message: error
                    });
                }
            });
        });
    }
    
    // Development mode detection (basic implementation)
    function detectDevelopmentMode() {
        if (!dcm_config.dev_detection) return;
        
        const threshold = 160;
        
        setInterval(function() {
            if (window.outerHeight - window.innerHeight > threshold || 
                window.outerWidth - window.innerWidth > threshold) {
                if (!developmentModeActive) {
                    developmentModeActive = true;
                    console.clear();
                    console.log('%cDevelopment Tools Detected', 'color: #007cba; font-size: 18px; font-weight: bold;');
                    console.log('%cContent management system is active.', 'color: #666; font-size: 14px;');
                }
            } else {
                developmentModeActive = false;
            }
        }, 500);
        
        // Disable common development shortcuts
        document.addEventListener('keydown', function(e) {
            if (e.key === 'F12' || 
                (e.ctrlKey && e.shiftKey && e.key === 'I') ||
                (e.ctrlKey && e.shiftKey && e.key === 'C') ||
                (e.ctrlKey && e.shiftKey && e.key === 'J') ||
                (e.ctrlKey && e.key === 'U')) {
                e.preventDefault();
                return false;
            }
        });
    }
    
    // Context menu protection
    function setupContextProtection() {
        if (!dcm_config.context_protection) return;
        
        $(document).on('contextmenu', '.dcm-action-button', function(e) {
            e.preventDefault();
            return false;
        });
        
        $(document).on('selectstart dragstart', '.dcm-action-button', function(e) {
            e.preventDefault();
            return false;
        });
    }
    
    // Initialize content management system
    $(document).ready(function() {
        displayContent();
        setupContextProtection();
        detectDevelopmentMode();
        
        // Handle content access requests
        $(document).on('click', '.dcm-action-button', function(e) {
            e.preventDefault();
            handleContentAccess($(this));
        });
    });
    
})(jQuery);